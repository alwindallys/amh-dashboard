import type { Pool } from "pg";
import type { Batch, Move, OutletType, Place, TraceData } from "../src/library/port/traceabilitySample.ts";

/** The branches a person may see. Nobody's scope is known until amh sends it (ADR-002), so callers pass [] for "nothing". */
export type Scope = "all" | string[];

// Where our own places stand: from the branches in report_customer_outlet, by city. shortcut: a new branch must be added here, until the ETL has a position in master_branch
const AT: Record<string, [lat: number, lng: number]> = {
  ACH: [5.5172, 95.3171], BJM: [-3.2556, 114.6082], BLP: [-1.25, 116.8978], DPS: [-8.6709, 115.2149], KDR: [-7.8102, 111.9918], MDN: [3.5671, 98.6871], MKS: [-5.0943, 119.4773], MLG: [-7.9466, 112.6226],
  MTR: [-8.5681, 116.1037], PKU: [0.5084, 101.4186], PLB: [-2.9485, 104.7846], SBY: [-7.2476, 112.7805], SMR: [-7.007, 110.3879], TGR: [-6.1461, 106.6274],
  AMP: [3.535, 98.718], // the middle of the Medan Amplas district, as no address is on record
};
const WAREHOUSES = ["AMP"];
const IN_MEDAN: Record<string, string> = { AMP: "Medan (Amplas)", MDN: "Medan (Katamso)" }; // two places in one city, told apart by where they stand
const JAKARTA = /^JKT ?- ?IDR$|SENTRA ASIA GEMILANG[ -]+(JKT|JAKARTA)$/i; // our Jakarta warehouse, spelled six ways; it has no database here, so what it sends counts as received
const typeOf = (t: string | null): OutletType => (t?.startsWith("Hospital") ? "Hospital" : t === "Pharmacy" ? "Retail pharmacy" : t === "Company" ? "Wholesaler" : ["Clinic", "Puskesmas", "Doctor", "Laboratory"].includes(t ?? "") ? "Clinic" : "Other");

// Branches write one batch as "20260121", "20260121 / 01-2031" or "20260121 ( JAN 31 )". Such names are one batch when their expiry falls in the same month; otherwise they stay apart, as a maker can use a number again.
const NAMES = `
  names as materialized (
    select product_id, batch_id, first_value(batch_id) over (partition by product_id, regexp_replace(batch_id, '\\s*(/\\s*\\d{2}-\\d{4}|\\(\\s*[A-Z]{3}\\s*\\d{2}\\s*\\))\\s*$', ''), coalesce(month, batch_id) order by length(batch_id), batch_id) as name
    from (select distinct on (product_id, batch_id) product_id, batch_id, to_char(expiry_date, 'YYYY-MM') as month -- the expiry typed in most often
      from (select product_id, batch_id, case when expiry_date between '2015-01-01' and '2045-01-01' then expiry_date end as expiry_date from (select product_id, batch_id, expiry_date from transaction_movement union all select product_id, batch_id, expiry_date from transaction_inventory) s) v
      group by product_id, batch_id, expiry_date order by product_id, batch_id, expiry_date is null, count(*) desc, expiry_date) b)`;

// A branch that only passes goods on in its books (in and out again under the sender's document) is not on their way, and one that books goods to itself moves nothing.
const MOVES = `
  with ${NAMES},
    raw as materialized (select v.*, n.name, upper(regexp_replace(v.document_no, '\\s', '', 'g')) as doc from transaction_movement v join names n using (product_id, batch_id)),
    -- a delivery note nobody booked in under its own number, and a receipt from ourselves that nobody sent: the same document when all products and quantities are equal, a batch agrees, it came within 14 days and nothing else fits either
    note as (select branch_id, partner_branch_id, doc, min(movement_date) as day, array_agg(product_id || ' ' || abs(movement_qty)::float8 order by product_id, abs(movement_qty)) as goods, array_agg(product_id || ' ' || name) as names
      from raw where movement_type = 'transfer_out' and partner_branch_id <> branch_id group by 1, 2, 3 having count(received_date) = 0),
    receipt as (select branch_id, doc, movement_date as day, movement_type, max(document_no) as document_no, array_agg(product_id || ' ' || abs(movement_qty)::float8 order by product_id, abs(movement_qty)) as goods, array_agg(product_id || ' ' || name) as names
      from raw r where (movement_type = 'transfer_in' or movement_type = 'received' and partner_name ~* '${JAKARTA.source}') and doc <> '' and not exists (select 1 from raw s where s.movement_type = 'transfer_out' and s.partner_branch_id = r.branch_id and s.doc = r.doc) group by 1, 2, 3, 4),
    pair as (select n.branch_id, n.partner_branch_id, n.doc, r.doc as got_doc, r.document_no as booked, r.day, r.movement_type, count(*) over (partition by n.branch_id, n.partner_branch_id, n.doc) as receipts, count(*) over (partition by r.branch_id, r.doc, r.day, r.movement_type) as notes
      from note n join receipt r on r.branch_id = n.partner_branch_id and r.goods = n.goods and r.names && n.names and r.day between n.day and n.day + 14),
    same as materialized (select * from pair where receipts = 1 and notes = 1),
    m as materialized (
      select v.movement_id, v.branch_id, v.movement_date, v.movement_type, v.document_no, v.product_id, v.name as batch_id, v.movement_qty, v.partner_id, v.partner_name, v.partner_branch_id, coalesce(v.received_date, s.day) as received_date, v.entered_at, v.doc, s.booked
      from raw v left join same s on v.movement_type = 'transfer_out' and s.branch_id = v.branch_id and s.partner_branch_id = v.partner_branch_id and s.doc = v.doc
      where not exists (select 1 from same g where g.movement_type = v.movement_type and g.partner_branch_id = v.branch_id and g.got_doc = v.doc and g.day = v.movement_date)), -- the transfer already brings those goods in
    sent as (select doc, product_id, partner_branch_id from m where movement_type = 'transfer_out' group by 1, 2, 3 having count(distinct branch_id) > 1),
    got as (select distinct doc, product_id, branch_id from m where movement_type in ('transfer_in', 'received')),
    -- goods a branch was sent and sent on under the same document went straight to where it sent them: Pekanbaru to Amplas, booked by way of Medan
    onward as (select doc, product_id, branch_id, max(partner_branch_id) as dest, max(received_date) as arrived from m where movement_type = 'transfer_out' and partner_branch_id <> branch_id group by 1, 2, 3 having count(distinct partner_branch_id) = 1),
    t as (
      select m.*, case when n.dest <> m.branch_id then n.dest when m.partner_branch_id = 'MDN' and m.doc ~ '-AMPLA?S' then 'AMP' else m.partner_branch_id end as dest, case when n.dest <> m.branch_id then n.arrived else m.received_date end as arrived
      from m left join onward n on m.movement_type = 'transfer_out' and n.doc = m.doc and n.product_id = m.product_id and n.branch_id = m.partner_branch_id),
    relayed as (select distinct doc, product_id, partner_branch_id as branch_id, dest as partner_branch_id from t where dest <> partner_branch_id)
  select left(md5(m.product_id || chr(31) || m.batch_id), 12) as batch, m.movement_date::text as day, m.movement_type as type, abs(m.movement_qty)::float8 as qty, m.document_no as doc,
    m.branch_id as branch, m.dest as other, m.partner_id as partner, m.partner_name as name, m.arrived::text as arrived, m.booked, case when m.entered_at::date = m.movement_date then to_char(m.entered_at, 'HH24:MI') end as time, m.movement_date < current_date - 14 as late,
    o.outlet_id as outlet, o.outlet_name, o.outlet_type, regexp_replace(o.outlet_city, '^(Kota|Kabupaten) ', '') as city, o.outlet_latitude as lat, o.outlet_longitude as lng
  from t m left join sent using (doc, product_id, partner_branch_id) left join got using (doc, product_id, branch_id) left join relayed r using (doc, product_id, branch_id, partner_branch_id)
    left join report_customer_outlet o on o.branch_id = m.branch_id and o.customer_id = m.partner_id
  where (m.movement_type in ('delivered', 'returned', 'transfer_out', 'received') or m.movement_type = 'opening' and m.movement_qty > 0) and m.movement_date <= current_date and m.dest is distinct from m.branch_id
    and not (m.movement_type = 'transfer_out' and (sent.doc is not null and got.doc is not null or r.doc is not null))
    and ($1::text[] is null or m.branch_id = any($1) or m.dest = any($1))
  order by m.movement_date, case when m.movement_type = 'opening' then 0 when m.movement_type = 'received' then 1 when m.arrived = m.movement_date then 2 else 3 end, time nulls last, m.movement_id` /* goods come in before they go out on the same day, whatever was typed in first */;
const BATCHES = `
  with ${NAMES}, s as (
    select v.branch_id, v.product_id, n.name as batch_id, v.expiry_date, v.stock, v.recorded from (
      select branch_id, product_id, batch_id, expiry_date, movement_qty as stock, 0 as recorded from transaction_movement
      union all select branch_id, product_id, batch_id, expiry_date, 0, batch_qty from transaction_inventory) v join names n using (product_id, batch_id)),
  b as (
    select product_id, batch_id, branch_id, round(sum(stock))::float8 as stock, sum(recorded)::float8 as recorded from s where $1::text[] is null or branch_id = any($1) group by 1, 2, 3),
  e as (select product_id, batch_id, mode() within group (order by expiry_date) filter (where expiry_date between '2015-01-01' and '2045-01-01') as expiry from s group by 1, 2) -- years such as 0209 and 3031 are typing mistakes
  select left(md5(product_id || chr(31) || batch_id), 12) as id, product_id as product, coalesce(p.product_name, product_id) as name, batch_id as no, e.expiry::text as expiry, case when e.expiry < current_date then 'Expired' when e.expiry <= current_date + 90 then 'Expiring' else 'Active' end as status,
    coalesce(json_object_agg(b.branch_id, b.stock) filter (where b.stock <> 0), '{}') as stock, coalesce(json_object_agg(b.branch_id, b.recorded) filter (where b.recorded <> 0), '{}') as recorded
  from e left join b using (product_id, batch_id) left join master_product p using (product_id) group by product_id, batch_id, p.product_name, e.expiry`;

// shortcut: the whole history in one reply, read again on every request; when it gets slow, keep it per scope and load (ADR-002, 6) or send a day at a time
export async function trace(pool: Pool, scope: Scope): Promise<TraceData> {
  const only = [scope === "all" ? null : scope];
  const [moves, batches, branches, day] = await Promise.all([pool.query(MOVES, only), pool.query(BATCHES, only), pool.query("select branch_id as id, branch_name as name from master_branch"), pool.query("select current_date::text as today")]);
  const places = new Map<string, Place>(), life = new Map<string, Move[]>(), today: string = day.rows[0].today;
  const add = (batch: string, m: Move) => (life.get(batch) ?? life.set(batch, []).get(batch)!).push(m);
  let last = today;
  for (const b of branches.rows) {
    const at = AT[b.id];
    places.set(b.id, { id: b.id, name: IN_MEDAN[b.id] ?? b.name, kind: !at ? "unmapped" : WAREHOUSES.includes(b.id) ? "warehouse" : "branch", city: IN_MEDAN[b.id] ? "Medan" : b.name, lat: at?.[0] ?? 0, lng: at?.[1] ?? 0 });
  }
  for (const r of moves.rows) {
    if (r.type === "opening" || r.type === "received") {
      const name = JAKARTA.test(r.name) ? "Jakarta" : r.name, from = r.type === "opening" ? "" : `S-${name}`;
      if (from && !places.has(from)) places.set(from, { id: from, name, kind: "principal", city: "", lat: 0, lng: 0 });
      add(r.batch, { day: r.day, ...(r.time && { time: r.time }), kind: r.type, qty: r.qty, from, to: r.branch, doc: r.doc ?? "" });
      continue;
    }
    last = r.day;
    let to: string = r.other;
    if (r.type !== "transfer_out") {
      const mapped = r.lat > -11.5 && r.lat < 6.5 && r.lng > 94.5 && r.lng < 141.5; // Indonesia; no position, or one abroad, is not drawn
      to = r.outlet ? `O${r.outlet}` : `C-${r.branch}-${r.partner}`;
      if (!places.has(to)) places.set(to, { id: to, name: r.outlet_name ?? r.name, kind: mapped ? "outlet" : "unmapped", city: r.city ?? "", lat: mapped ? r.lat : 0, lng: mapped ? r.lng : 0, branch: r.branch, type: typeOf(r.outlet_type) });
    }
    const back = r.type === "returned", out = r.type === "transfer_out";
    const move: Move = { day: r.day, ...(r.time && { time: r.time }), kind: back ? "returned" : out ? "transferred" : "delivered", qty: r.qty, from: back ? to : r.branch, to: back ? r.branch : to, doc: r.doc ?? "", ...(out && (r.arrived ? { arrived: r.arrived, ...(r.booked && { booked: r.booked }) } : r.late ? { unbooked: true } : {})) };
    add(r.batch, move);
  }
  const shown = batches.rows.filter((b) => life.has(b.id) || Object.keys(b.recorded).length);
  return {
    lastDay: last, places: [...places.values()],
    products: [...new Map(shown.map((b) => [b.product, { id: b.product as string, name: b.name as string, principal: "" }])).values()],
    batches: shown.map((b): Batch => ({ id: b.id, product: b.product, no: b.no === "NO BATCH" ? "No batch" : b.no, expiry: b.expiry, status: b.status, stock: b.stock, recorded: b.recorded, moves: life.get(b.id) ?? [] })),
  };
}
