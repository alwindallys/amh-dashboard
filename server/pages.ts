import type { Pool, PoolClient } from "pg";
import { cleanPage, type Page } from "../src/home/layout.ts";

export type User = { sub: string; name: string; admin: boolean };
export type Scope = "global" | "personal";
export class HttpError extends Error {
  status: number; // written out because Node runs this file as is and does not accept constructor parameter properties
  constructor(status: number) { super("Request failed"); this.status = status; }
}

type Row = { id: string; scope: Scope; owner_sub: string; owner_name: string; doc: Page; version: number; shares: string[] };

// The one rule for who may see a page: everyone sees global pages, the owner sees theirs, and people it is shared with see it
const visible = `deleted_at is null and (scope = 'global' or owner_sub = $1 or exists (select 1 from page_shares s where s.page_id = pages.id and s.sub = $1))`;
const columns = `id, scope, owner_sub, owner_name, doc, version,
  case when owner_sub = $1 then (select coalesce(array_agg(sub order by sub), '{}') from page_shares where page_id = pages.id) else '{}' end as shares`;
const canEdit = (r: Row, u: User) => (r.scope === "global" ? u.admin : r.owner_sub === u.sub);
const out = (r: Row, u: User) => ({ ...r.doc, id: r.id, scope: r.scope, mine: r.owner_sub === u.sub, owner: r.owner_name, canEdit: canEdit(r, u), version: r.version, shares: r.shares });

const tx = async <T>(pool: Pool, fn: (c: PoolClient) => Promise<T>) => {
  const c = await pool.connect();
  try {
    await c.query("begin");
    const v = await fn(c);
    await c.query("commit");
    return v;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
};
const audit = (c: PoolClient, u: User, action: string, page: string, detail: object = {}) =>
  c.query("insert into audit (actor_sub, action, page_id, detail) values ($1, $2, $3, $4)", [u.sub, action, page, detail]);
// A page the person cannot see is "not found", so its existence is not revealed; one they can see but not change is the same
async function editable(c: PoolClient, u: User, id: string) {
  const { rows } = await c.query<Row>(`select ${columns} from pages where id = $2 and ${visible} for update`, [u.sub, id]);
  if (!rows[0] || !canEdit(rows[0], u)) throw new HttpError(404);
  return rows[0];
}
const clean = (doc: unknown) => cleanPage(doc) ?? (() => { throw new HttpError(400); })();

export async function list(pool: Pool, u: User) {
  const { rows } = await pool.query<Row>(`select ${columns} from pages where ${visible} order by scope = 'global' desc, created_at, id`, [u.sub]);
  return rows.map((r) => out(r, u));
}

// The browser picks the id, so retrying a create that already worked is safe: the second try is a conflict, not a duplicate
export const create = (pool: Pool, u: User, id: string, doc: unknown, scope: Scope = "personal") =>
  tx(pool, async (c) => {
    if (scope === "global" && !u.admin) throw new HttpError(403);
    const d = clean(doc);
    const { rows } = await c.query<Row>(
      `insert into pages (id, scope, owner_sub, owner_name, doc) values ($2, $3, $1, $4, $5) on conflict (id) do nothing
       returning id, scope, owner_sub, owner_name, doc, version, '{}'::text[] as shares`,
      [u.sub, id, scope, u.name, d]);
    if (!rows[0]) throw new HttpError(409);
    await audit(c, u, "create", id, { scope });
    return out(rows[0], u);
  });

export const update = (pool: Pool, u: User, id: string, doc: unknown, version: number, scope?: Scope) =>
  tx(pool, async (c) => {
    const row = await editable(c, u, id);
    const d = clean(doc);
    if (row.version !== version) throw new HttpError(409);
    // Publishing or unpublishing is for admins, and only for their own page or one that is already published
    if (scope && scope !== row.scope && !(u.admin && (row.scope === "global" || row.owner_sub === u.sub))) throw new HttpError(403);
    const { rows } = await c.query<Row>(
      `update pages set doc = $2, scope = $3, version = version + 1, updated_at = now() where id = $1
       returning id, scope, owner_sub, owner_name, doc, version, $4::text[] as shares`,
      [id, d, scope ?? row.scope, row.shares]);
    await audit(c, u, "update", id, { scope: rows[0].scope });
    return out(rows[0], u);
  });

export const remove = (pool: Pool, u: User, id: string) =>
  tx(pool, async (c) => {
    await editable(c, u, id);
    await c.query("update pages set deleted_at = now() where id = $1", [id]);
    await audit(c, u, "delete", id);
  });

// Replaces who a personal page is shared with; they can view it and nothing else
export const setShares = (pool: Pool, u: User, id: string, subs: string[]) =>
  tx(pool, async (c) => {
    const row = await editable(c, u, id);
    if (row.scope !== "personal") throw new HttpError(400);
    const to = [...new Set(subs)].filter((s) => s !== u.sub);
    await c.query("delete from page_shares where page_id = $1", [id]);
    if (to.length) await c.query("insert into page_shares (page_id, sub, created_by) select $1, unnest($2::text[]), $3", [id, to, u.sub]);
    await audit(c, u, "share", id, { count: to.length });
    return to;
  });
