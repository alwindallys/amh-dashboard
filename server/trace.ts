// Trace reads the clean tables the nightly load makes (amhinsight-database, database/trace.sql): one small query per click, and the page only shows the answer
import type { Pool } from "pg";
import type { BatchView, DayView, Found, ProductView, Start } from "../src/trace/types.ts";

/** The branches a person may see. Nobody's scope is known until amh sends it (ADR-002), so callers pass [] for "nothing". In every query $1 is that scope, null for all. */
export type Scope = "all" | string[];
const only = (scope: Scope) => (scope === "all" ? null : scope);

export const KINDS = ["delivered", "transferred", "returned"], STATUSES = ["Active", "Expiring", "Expired", "Recalled"];
const BETWEEN = "m.kind in ('delivered', 'transferred', 'returned')"; // what moves between places; how a batch came in is only in its lifetime
const SEEN = "($1::text[] is null or m.from_branch = any($1) or m.to_branch = any($1)) and m.day <= current_date";
// what depends on today, so the load cannot know it
const STATUS = "case when b.expiry < current_date then 'Expired' when b.expiry <= current_date + 90 then 'Expiring' else 'Active' end";
const OPEN = "m.kind = 'transferred' and m.arrived is null", LATE = `(${OPEN} and m.day < current_date - 14)`, WAY = `(${OPEN} and m.day >= current_date - 14)`;
const MOVE = `m.*, b.name, b.no, b.expiry, b.unit, ${STATUS} as status, ${LATE} as late, ${WAY} as way from trace_move m join trace_batch b on b.id = m.batch`;
const batchJson = (id: string) => `json_build_object('id', ${id}, 'name', name, 'no', no, 'expiry', expiry, 'unit', unit, 'status', status)`;
// Accurate has one type for every stock adjustment, so a write-off is one going out that the branch numbered as expired (ADJ/EXP-ACH/25-001), or whose keterangan says expired, damaged or destroyed, and not a swap, a sample, a trial or a miscount
const WRITEOFF = String.raw`kind = 'adjusted' and to_id = '' and (doc ~* '^ADJ/(EXP|ED)-' or memo ~* '\m(ED|EXP|EXPIRED?|RUSAK|(PE|DI)?MUSNAH\w*)\M' and memo !~* 'TUKAR|PENGG?ANTI|DIGANTI|PENYESUAIAN|TRIAL|SAMP|SHOWING|KURANG|LEBIH')`;
const row = (more = "") => `json_build_object('id', id::text, 'b', ${batchJson("batch")}, 'm', json_strip_nulls(json_build_object('day', day, 'time', time, 'kind', case when ${WRITEOFF} then 'writeoff' when twin is not null then 'transferred' else kind end, 'qty', qty, 'from', from_id, 'to', to_id, 'doc', doc, 'arrived', arrived, 'booked', booked, 'got', got, 'memo', memo, 'unbooked', nullif(late, false),
  case when kind = 'booked' then 'sentAs' else 'gotAs' end, (select t.no from trace_batch t where t.id = twin)${more})))`; // a transfer whose receiver wrote another batch is in both: booked in the receiver's, so that nothing goes out there twice
const ON_MAP = "kind in ('branch', 'warehouse', 'outlet')";
const PLACE = "'id', p.id, 'name', p.name, 'kind', p.kind, 'city', p.city, 'lat', p.lat, 'lng', p.lng, 'branch', p.branch, 'type', p.type";
/** What the movements add up to at each of their ends; rows names them. got: what comes in at the far end, which for a batch is what was booked in there, so that in less out is its stock. */
const sums = (rows: string, got = "m.qty") => `
  ends as (select e.* from ${rows} m
    cross join lateral (values (m.from_id, 0, case when m.kind = 'booked' and m.to_id <> '' then 0 else m.qty end, 0), (m.to_id, case when ${OPEN} then 0 else ${got} end, 0, case when m.way then m.qty else 0 end)) e(id, "in", "out", way)),
  sums as (select id, json_build_object('in', sum("in"), 'out', sum("out"), 'way', sum(way)) as sum from ends group by id)`;
const list = (what: string, from: string, order = "") => `(select coalesce(json_agg(${what}${order && ` order by ${order}`}), '[]') from ${from})`;

const START = `
  select coalesce((select m.day from trace_move m where ${BETWEEN} and ${SEEN} order by m.day limit 1), current_date)::text as first,
    coalesce((select m.day from trace_move m where ${BETWEEN} and ${SEEN} order by m.day desc limit 1), current_date)::text as last,
    ${list(`json_strip_nulls(json_build_object(${PLACE}))`, "trace_place p where p.kind in ('branch', 'warehouse')", "p.name")} as branches, not exists (select 1 from trace_move m where ${SEEN}) as empty`;
export const start = async (pool: Pool, scope: Scope): Promise<Start> => (await pool.query(START, [only(scope)])).rows[0];

export type Ask = { day: string; branch: string | null; kinds: string[]; statuses: string[]; place: string | null };
// $2 day, $3 branch, $4 kinds, $5 statuses, $6 place
const DAY = `
  with d as materialized (select ${MOVE} where m.day = $2 and ${BETWEEN} and ${SEEN}),
  base as (select * from d where status = any($5) and ($3::text is null or $3 in (from_branch, to_branch)) and ($6::text is null or $6 in (from_id, to_id))),
  shown as materialized (select * from base where kind = any($4)),
  held as materialized (select s.branch, s.recorded, b.id, b.name, b.no, b.expiry, b.unit, b.status from trace_stock s join (select b.*, ${STATUS} as status from trace_batch b) b on b.id = s.batch
    where s.recorded > 0 and b.status <> 'Active' and b.status = any($5) and ($1::text[] is null or s.branch = any($1)) and ($3::text is null or s.branch = $3)),
  ${sums("shown")}
  select ${list(row(), "shown", "status = 'Recalled' desc, pos")} as rows,
    ${list(`json_strip_nulls(json_build_object(${PLACE}, 'sum', s.sum))`, "trace_place p left join sums s using (id) where p.id = $6 or p.id in (select from_id from shown union select to_id from shown)")} as places,
    (select coalesce(json_object_agg(kind, n), '{}') from (select kind, count(*) as n from base group by 1) c) as counts,
    (select coalesce(json_object_agg(at, n), '{}') from (select at, count(*) as n from d cross join lateral (select from_branch as at union select to_branch) h group by 1) c) as branches,
    ${list("json_build_object('at', branch, 'status', status, 'n', n)", "(select branch, status, count(*) as n from held group by 1, 2) w")} as warn,
    case when $6::text is not null then json_build_object('batches', (select count(distinct batch) from shown), 'in', (select coalesce(sum(qty), 0) from shown m where to_id = $6 and not (${OPEN})), 'out', (select coalesce(sum(qty), 0) from shown where from_id = $6),
      'held', ${list(`json_build_object('qty', recorded, 'b', ${batchJson("id")})`, "held where branch = $6", "status = 'Recalled' desc, status = 'Expiring' desc, expiry, name")}) end as place,
    $6::text is null or exists (select 1 from trace_place p where p.id = $6 and p.${ON_MAP} and (p.kind <> 'outlet' or $1::text[] is null or p.branch = any($1))) as found`;
/** Null when the place is not one the person can open. */
export async function day(pool: Pool, scope: Scope, a: Ask): Promise<DayView | null> {
  const { found, ...view } = (await pool.query(DAY, [only(scope), a.day, a.branch, a.kinds, a.statuses, a.place])).rows[0];
  return found ? view : null;
}

// $2 batch. Jakarta (JKT) has no stock figure, so it is null there, and it is only listed for what is on its way to it
const BATCH = `
  with l as materialized (select ${MOVE} where m.batch = $2 and ${SEEN}),
  stock as (select branch as at, stock as qty, recorded from trace_stock where batch = $2 and ($1::text[] is null or branch = any($1))),
  ways as materialized (select from_id, to_id, sum(qty) as qty from l where way group by 1, 2),
  -- what a place had before and after an adjustment or a booked line, in the order things came in and went out there: all of them add up to its stock
  runs as (select id, json_build_array(round((had - d)::numeric, 3)::float8, round(had::numeric, 3)::float8) as stock from (
    select m.id, m.kind, m.twin, e.at, e.d, coalesce(nullif(m.to_id, ''), m.from_id) as own, sum(e.d) over (partition by e.at order by e.day, e.d < 0, m.id) as had from l m
      cross join lateral (values (m.from_id, m.day, case when m.kind = 'booked' and m.to_id <> '' then 0 else -m.qty end), (m.to_id, coalesce(m.arrived, m.day), case when m.kind = 'transferred' and m.arrived is null then 0 else coalesce(m.got, m.qty) end)) e(at, day, d)) r
    where kind in ('adjusted', 'booked') and at = own and twin is null),
  own as (select p.* from trace_place p where p.${ON_MAP} and p.id in (select from_id from l union select to_id from l union select at from stock where qty > 0 or recorded > 0)),
  ${sums("l", "coalesce(m.got, m.qty)")}
  select (select ${batchJson("id")} from (select b.*, ${STATUS} as status from trace_batch b where b.id = $2) b) as batch,
    ${list(row(", 'stock', stock"), "l left join runs using (id)", "id")} as rows,
    ${list(`json_strip_nulls(json_build_object(${PLACE}, 'sum', s.sum))`, "trace_place p left join sums s using (id) where p.id in (select from_id from l union select to_id from l union select at from stock)")} as places,
    ${list("id", "own")} as own,
    ${list("json_build_object('at', at, 'qty', qty, 'recorded', recorded)", "(select * from stock union all select at, case when at <> 'JKT' then 0 end, case when at <> 'JKT' then 0 end from (select from_id as at from ways where from_id <> 'JKT' union select to_id from ways) w where at not in (select at from stock)) s", "qty desc nulls last, recorded desc nulls last, at")} as stock,
    ${list("json_build_object('from', from_id, 'to', to_id, 'qty', qty)", "ways", "qty desc")} as ways,
    (select coalesce(sum(qty), 0)::float8 from stock) as "onHand", (select coalesce(sum(qty), 0)::float8 from ways) as transit,
    (select count(*)::int from l where kind not in ('opening', 'adjusted')) as moved, (select count(distinct to_id)::int from l where kind = 'opening' and to_id <> '') as openings,
    exists (select 1 from trace_move where batch = $2 and (kind = 'received' or kind = 'opening' and to_id <> '')) as sourced -- whoever asks: a receipt they may not see is still one
  where exists (select 1 from l) or exists (select 1 from stock where recorded <> 0)`;
/** Null when there is no such batch, or none the person may see. */
export const batch = async (pool: Pool, scope: Scope, id: string): Promise<BatchView | null> => (await pool.query(BATCH, [only(scope), id])).rows[0] ?? null;

/** The batches a person may see: one that moved from or to their branches, or lies there. */
const MAY = `($1::text[] is null or exists (select 1 from trace_move m where m.batch = b.id and ${SEEN}) or exists (select 1 from trace_stock s where s.batch = b.id and s.branch = any($1)))`;

// $2 any batch of the product, as products have no id of their own; $3 how many to send. In stock first, then the last moved
const PRODUCT = `
  with b as materialized (select b.*, ${STATUS} as status from trace_batch b where b.name = (select name from trace_batch where id = $2) and ${MAY}),
  st as (select s.batch, sum(s.stock) as qty, json_agg(json_build_object('at', p.name, 'qty', s.stock) order by s.stock desc) filter (where s.stock <> 0) as at
    from trace_stock s join b on b.id = s.batch join trace_place p on p.id = s.branch where $1::text[] is null or s.branch = any($1) group by 1),
  mv as (select m.batch, max(m.day) as last from trace_move m join b on b.id = m.batch where m.kind not in ('opening', 'adjusted') and ${SEEN} group by 1),
  r as (select b.*, coalesce(st.qty, 0) as qty, coalesce(st.at, '[]') as at, mv.last from b left join st on st.batch = b.id left join mv on mv.batch = b.id order by coalesce(st.qty, 0) > 0 desc, mv.last desc nulls last, b.no limit $3)
  select (select name from b limit 1) as name, (select count(*)::int from b) as total,
    ${list(`json_build_object('b', ${batchJson("id")}, 'qty', qty, 'stock', at, 'last', last)`, "r", "qty > 0 desc, last desc nulls last, no")} as batches
  where exists (select 1 from b)`;
/** Null when there is no such product, or none of it the person may see. */
export const product = async (pool: Pool, scope: Scope, id: string, all: boolean): Promise<ProductView | null> => (await pool.query(PRODUCT, [only(scope), id, all ? null : 20])).rows[0] ?? null;

// Words in a product's name give the product, not each of its batches. $2 the words in lower case; strpos, so that % and _ are only characters. shortcut: reads every document number, about 0.2 s when none fits; add a pg_trgm index in trace.sql when that gets slow
const FIND = `
  with f as materialized (select b.id, b.name, b.no, b.expiry, b.unit, ${STATUS} as status, strpos(lower(b.name), $2) > 0 as named from trace_batch b where strpos(b.find, $2) > 0 and ${MAY}),
  n as (select min(id) as id, name, count(*)::int as n from f where named group by name order by n desc, name limit 6),
  b as (select * from f where not named or strpos(lower(no), $2) > 0 order by lower(no) = $2 desc, name, no limit 5),
  p as (select * from trace_place p where p.${ON_MAP} and strpos(lower(p.name || ' ' || p.city), $2) > 0 and (p.kind <> 'outlet' or $1::text[] is null or p.branch = any($1)) order by p.kind = 'outlet', p.name limit 5),
  m as (select ${MOVE} where length($2) >= 3 and strpos(lower(m.doc), $2) > 0 and ${BETWEEN} and ${SEEN} order by m.day desc, m.pos limit 5)
  select ${list("json_build_object('id', id, 'name', name, 'n', n)", "n", "n desc, name")} as products, ${list(batchJson("id"), "b", "lower(no) = $2 desc, name, no")} as batches, ${list(`json_strip_nulls(json_build_object(${PLACE}))`, "p", "p.kind = 'outlet', p.name")} as places,
    ${list(`json_build_object('id', id::text, 'doc', doc, 'day', day, 'b', ${batchJson("batch")})`, "m", "day desc, pos")} as documents`;
export const find = async (pool: Pool, scope: Scope, words: string): Promise<Found> => (await pool.query(FIND, [only(scope), words.trim().toLowerCase()])).rows[0];
