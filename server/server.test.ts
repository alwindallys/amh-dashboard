// Needs a PostgreSQL database it may create a schema in: set DASHBOARD_TEST_DATABASE_URL, otherwise these tests are skipped
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import * as pages from "./pages.ts";
import type { User } from "./pages.ts";
import { trace } from "./trace.ts";

const url = process.env.DASHBOARD_TEST_DATABASE_URL;
const schema = `dash_test_${randomUUID().slice(0, 8)}`;
const doc = (name: string) => ({ name, tiles: [{ id: "revenue", size: "3w1" }], quiet: [] });
const ana: User = { sub: "ana", name: "Ana", admin: false }, ben: User = { sub: "ben", name: "Ben", admin: false }, root: User = { sub: "root", name: "Root", admin: true };
const status = (p: Promise<unknown>) => p.then(() => 200, (e) => e.status);

describe.skipIf(!url)("pages", () => {
  let pool: pg.Pool;
  beforeAll(async () => {
    const admin = new pg.Pool({ connectionString: url });
    await admin.query(`create schema ${schema}`);
    await admin.end();
    pool = new pg.Pool({ connectionString: url, options: `-c search_path=${schema}` });
    await pool.query(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
  });
  afterAll(async () => {
    await pool.query(`drop schema ${schema} cascade`);
    await pool.end();
  });

  it("keeps a personal page private until it is shared, and a viewer can only look", async () => {
    const id = randomUUID();
    await pages.create(pool, ana, id, doc("Mine"));
    expect((await pages.list(pool, ben)).map((p) => p.id)).not.toContain(id);
    expect(await status(pages.update(pool, ben, id, doc("Hacked"), 1))).toBe(404);

    await pages.setShares(pool, ana, id, ["ben"]);
    const seen = (await pages.list(pool, ben)).find((p) => p.id === id)!;
    expect(seen).toMatchObject({ name: "Mine", mine: false, canEdit: false, owner: "Ana", shares: [] });
    expect(await status(pages.update(pool, ben, id, doc("Hacked"), 1))).toBe(404);
    expect(await status(pages.remove(pool, ben, id))).toBe(404);
    expect(await status(pages.setShares(pool, ben, id, ["ben", "cy"]))).toBe(404);

    // Sharing is live: the viewer sees the owner's next save, and loses the page when sharing stops
    await pages.update(pool, ana, id, doc("Renamed"), 1);
    expect((await pages.list(pool, ben)).find((p) => p.id === id)?.name).toBe("Renamed");
    await pages.setShares(pool, ana, id, []);
    expect((await pages.list(pool, ben)).map((p) => p.id)).not.toContain(id);
  });

  it("lets only admins publish, and everyone then sees the page but only admins edit it", async () => {
    const id = randomUUID();
    expect(await status(pages.create(pool, ana, randomUUID(), doc("X"), "global"))).toBe(403);
    await pages.create(pool, root, id, doc("For all"), "global");
    expect((await pages.list(pool, ana)).find((p) => p.id === id)).toMatchObject({ scope: "global", canEdit: false });
    expect(await status(pages.update(pool, ana, id, doc("Mine now"), 1))).toBe(404);
    expect(await status(pages.update(pool, { ...root, sub: "root2" }, id, doc("By another admin"), 1))).toBe(200);

    const own = randomUUID();
    await pages.create(pool, ana, own, doc("Ana's"));
    expect(await status(pages.update(pool, ana, own, doc("Ana's"), 1, "global"))).toBe(403);
    expect(await status(pages.update(pool, ana, id, doc("x"), 2, "personal"))).toBe(404);
  });

  it("rejects a stale save, a duplicate create and a document that is not a page", async () => {
    const id = randomUUID();
    await pages.create(pool, ana, id, doc("A"));
    expect(await status(pages.create(pool, ana, id, doc("A")))).toBe(409);
    expect(await status(pages.create(pool, ben, id, doc("B")))).toBe(409);
    expect((await pages.update(pool, ana, id, doc("B"), 1)).version).toBe(2);
    expect(await status(pages.update(pool, ana, id, doc("C"), 1))).toBe(409);
    expect(await status(pages.update(pool, ana, id, { nope: true }, 2))).toBe(400);
    // Unknown panels are dropped on the way in, same as when a browser layout is loaded
    const row = await pages.update(pool, ana, id, { name: "D", tiles: [{ id: "nope", size: "3w1" }, { id: "revenue", size: "bad" }], quiet: [] }, 2);
    expect(row.tiles).toEqual([{ id: "revenue", size: "3w1" }]);
  });

  it("hides a deleted page and writes an audit row for each change", async () => {
    const id = randomUUID();
    await pages.create(pool, ana, id, doc("Gone"));
    await pages.remove(pool, ana, id);
    expect((await pages.list(pool, ana)).map((p) => p.id)).not.toContain(id);
    expect(await status(pages.update(pool, ana, id, doc("Back"), 1))).toBe(404);
    const { rows } = await pool.query("select action from audit where page_id = $1 order by id", [id]);
    expect(rows.map((r) => r.action)).toEqual(["create", "delete"]);
  });
});

describe.skipIf(!url)("http", () => {
  const origin = "http://127.0.0.1:3100";
  let pool: pg.Pool, base: string, close: () => void;
  const schemaName = `dash_http_${randomUUID().slice(0, 8)}`;
  beforeAll(async () => {
    const admin = new pg.Pool({ connectionString: url });
    await admin.query(`create schema ${schemaName}`);
    await admin.end();
    pool = new pg.Pool({ connectionString: url, options: `-c search_path=${schemaName}` });
    await pool.query(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
    const server = createApp(pool, { origins: [origin], admins: ["dev-root"], devAuth: true, secure: false }).listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    close = () => server.close();
  });
  afterAll(async () => {
    close();
    await pool.query(`drop schema ${schemaName} cascade`);
    await pool.end();
  });

  const signIn = async (name: string) => {
    const r = await fetch(`${base}/auth/dev`, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ name, return: `${origin}/standalone.html` }) });
    expect(r.status).toBe(303);
    expect(r.headers.get("location")).toBe(`${origin}/standalone.html`);
    return r.headers.get("set-cookie")!.split(";")[0];
  };
  const call = (cookie: string | null, path: string, init: RequestInit = {}, from: string | null = origin) =>
    fetch(base + path, { ...init, headers: { ...(cookie ? { cookie } : {}), ...(from ? { origin: from } : {}), "content-type": "application/json" } });

  it("without sign-in: the dev person in development, 401 otherwise; returns only to an allowed origin", async () => {
    expect(await (await call(null, "/api/me")).json()).toEqual({ sub: "dev-root", name: "Root", admin: true });
    const strict = createApp(pool, { origins: [origin], admins: [], devAuth: false, secure: false }).listen(0, "127.0.0.1");
    await new Promise((r) => strict.once("listening", r));
    const at = `http://127.0.0.1:${(strict.address() as AddressInfo).port}/api/me`;
    expect((await fetch(at)).status).toBe(401);
    expect((await fetch(at, { headers: { cookie: "dashboard_session=nope" } })).status).toBe(401);
    strict.close();
    const r = await fetch(`${base}/auth/dev`, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ name: "Eve", return: "https://evil.example/" }) });
    expect(r.headers.get("location")).toBe(origin);
  });

  it("answers the allowed origin with credentials, and refuses a change from another origin", async () => {
    const cookie = await signIn("Root");
    const me = await call(cookie, "/api/me");
    expect(me.headers.get("access-control-allow-origin")).toBe(origin);
    expect(me.headers.get("access-control-allow-credentials")).toBe("true");
    expect(await me.json()).toMatchObject({ sub: "dev-root", name: "Root", admin: true });
    const id = randomUUID(), body = JSON.stringify({ id, doc: doc("P") });
    expect((await call(cookie, "/api/pages", { method: "POST", body }, "https://evil.example")).status).toBe(403);
    expect((await call(cookie, "/api/pages", { method: "POST", body }, null)).status).toBe(403);
    expect((await call(cookie, "/api/pages", { method: "POST", body })).status).toBe(201);
    expect(((await (await call(cookie, "/api/pages")).json()) as { id: string }[]).map((p) => p.id)).toContain(id);
  });

  it("shares a page over HTTP and does not leak the cause of a failure", async () => {
    const [ana, ben] = [await signIn("Ana"), await signIn("Ben")];
    const id = randomUUID();
    await call(ana, "/api/pages", { method: "POST", body: JSON.stringify({ id, doc: doc("Shared") }) });
    expect((await call(ben, `/api/pages/${id}`, { method: "DELETE" })).status).toBe(404);
    expect((await call(ana, `/api/pages/${id}/shares`, { method: "PUT", body: JSON.stringify({ subs: ["dev-ben"] }) })).status).toBe(200);
    const mine = (await (await call(ben, "/api/pages")).json()) as { id: string; canEdit: boolean }[];
    expect(mine.find((p) => p.id === id)?.canEdit).toBe(false);
    const bad = await call(ana, `/api/pages/${id}`, { method: "PUT", body: "{not json" });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({});
  });
});

describe.skipIf(!url)("trace", () => {
  let pool: pg.Pool;
  const schemaName = `dash_trace_${randomUUID().slice(0, 8)}`;
  beforeAll(async () => {
    const admin = new pg.Pool({ connectionString: url });
    await admin.query(`create schema ${schemaName}`);
    await admin.end();
    pool = new pg.Pool({ connectionString: url, options: `-c search_path=${schemaName}` });
    await pool.query(`
      create table master_branch (branch_id text, branch_name text); insert into master_branch values ('AMP','Amplas'),('MDN','Medan'),('ACH','Aceh'),('DPS','Bali');
      create table master_product (product_id text, product_name text); insert into master_product values ('X1','Gauze');
      create table transaction_inventory (branch_id text, product_id text, batch_id text, expiry_date date, batch_qty bigint); insert into transaction_inventory values ('ACH','X1','B1','2020-01-31',4), ('MDN','X1','B90',current_date + 90,1), ('MDN','X1','B91',current_date + 91,1);
      create table report_customer_outlet (outlet_id bigint, branch_id text, customer_id text, outlet_name text, outlet_type text, outlet_city text, outlet_latitude float8, outlet_longitude float8);
      insert into report_customer_outlet values (7,'ACH','1','RSUD X','Hospital (B)','Kota Banda Aceh',5.5,95.3), (8,'DPS','2','Abroad','Clinic',null,-33.7,150.9);
      create table transaction_movement (movement_id int generated always as identity, branch_id text, movement_date date, movement_type text, document_no text, product_id text, batch_id text, expiry_date date, movement_qty numeric, partner_id text, partner_name text, partner_branch_id text, received_date date, entered_at timestamp);
      insert into transaction_movement (branch_id, movement_date, movement_type, document_no, product_id, batch_id, expiry_date, movement_qty, partner_id, partner_name, partner_branch_id, received_date) values
        ('AMP','2026-01-05','transfer_out','SJ/1','X1','B1','2020-01-31',-5,'9','ALEXA ACEH','ACH','2026-01-06'),
        ('MDN','2026-01-05','transfer_in','SJ/ 1','X1','B1','2020-01-31',5,'9','MDN - IDR','MDN',null), -- Medan only books it through
        ('MDN','2026-01-05','transfer_out','SJ/1','X1','B1','2020-01-31',-5,'9','ALEXA ACEH','ACH','2026-01-06'),
        ('ACH','2026-01-06','transfer_in','SJ/1','X1','B1','2020-01-31',5,'9','MDN - IDR','MDN',null),
        ('ACH','2026-01-07','delivered','F/1','X1','B1','2020-01-31',-1,'1','RSUD X',null,null),
        ('DPS','2026-01-08','delivered','F/2','X1','NO BATCH',null,-2,'2','ABROAD',null,null),
        ('MDN','2026-01-09','transfer_out','P/1','X1','NO BATCH',null,-3,'9','ALEXA MEDAN','MDN',null), -- to itself
        ('MDN','2026-01-09','transfer_out','SJ/2','X1','NO BATCH',null,-3,'9','ALEXA BALI','DPS',null),
        ('AMP','2026-01-05','received','P/9','X1','B1','2020-01-31',9,'5','PT. SENTRA ASIA GEMILANG - JKT',null,null),
        ('AMP','2025-01-01','opening',null,'X1','B1','2020-01-31',2,null,null,null,null),
        ('ACH','2025-01-01','opening',null,'X1','B1','2020-01-31',-1,null,null,null,null), -- a debt in the books, not stock
        ('ACH','2026-02-01','transfer_out','SJ/ACH-AMPLS/1','X1','B2',null,-6,'9','ALEXA MEDAN','MDN','2026-02-02'), -- to Amplas by way of Medan's books
        ('MDN','2026-02-02','transfer_in','SJ/ACH-AMPLS/1','X1','B2',null,6,'9','ALEXA ACEH','ACH',null),
        ('MDN','2026-02-02','transfer_out','SJ/ACH-AMPLS/1','X1','B2',null,-6,'9','ALEXA MEDAN','AMP','2026-02-03'),
        ('ACH','2026-02-05','transfer_out','SJ/ACH-AMPLS/2','X1','B2',null,-1,'9','ALEXA MEDAN','MDN','2026-02-06'), -- Medan did not send it on yet
        ('ACH','2026-02-07','transfer_out','SJ/ACH-MDN/3','X1','B2',null,-2,'9','ALEXA MEDAN','MDN','2026-02-08'),
        ('MDN',current_date,'transfer_out','SJ/3','X1','NO BATCH',null,-3,'9','ALEXA BALI','DPS',null);`);
  });
  afterAll(async () => {
    await pool.query(`drop schema ${schemaName} cascade`);
    await pool.end();
  });

  it("shows a shipment once, from where it left, and says what was never booked in", async () => {
    const t = await trace(pool, "all"), b1 = t.batches.find((b) => b.no === "B1")!, none = t.batches.find((b) => b.no === "No batch")!;
    expect(t.places.find((p) => p.id === "S-Jakarta")).toMatchObject({ name: "Jakarta", kind: "principal" });
    expect(b1.moves).toEqual([
      { day: "2025-01-01", kind: "opening", qty: 2, from: "", to: "AMP", doc: "" },
      { day: "2026-01-05", kind: "received", qty: 9, from: "S-Jakarta", to: "AMP", doc: "P/9" },
      { day: "2026-01-05", kind: "transferred", qty: 5, from: "AMP", to: "ACH", doc: "SJ/1", arrived: "2026-01-06" },
      { day: "2026-01-07", kind: "delivered", qty: 1, from: "ACH", to: "O7", doc: "F/1" }]);
    expect(b1).toMatchObject({ status: "Expired", expiry: "2020-01-31", stock: { AMP: 6, ACH: 3 }, recorded: { ACH: 4 } });
    expect(none.moves.map((m) => [m.doc, !!m.unbooked])).toEqual([["F/2", false], ["SJ/2", true], ["SJ/3", false]]);
    expect(t.places.filter((p) => p.city === "Medan").map((p) => p.name)).toEqual(["Medan (Amplas)", "Medan (Katamso)"]);
    expect(["B90", "B91"].map((no) => t.batches.find((b) => b.no === no)?.status)).toEqual(["Expiring", "Active"]);
    const kind = (id: string) => t.places.find((p) => p.id === id)?.kind;
    expect([kind("AMP"), kind("MDN"), kind("O7"), kind("O8")]).toEqual(["warehouse", "branch", "outlet", "unmapped"]);
  });

  it("gives an entry time only when a document was typed in on its own day, and orders the day by it", async () => {
    await pool.query(`insert into transaction_movement (branch_id, movement_date, movement_type, document_no, product_id, batch_id, movement_qty, partner_id, partner_name, entered_at) values
      ('ACH','2026-03-02','delivered','F/late','X1','B3',-1,'1','RSUD X','2026-03-04 08:00'), ('ACH','2026-03-02','delivered','F/two','X1','B3',-1,'1','RSUD X','2026-03-02 14:05'),
      ('ACH','2026-03-02','delivered','F/one','X1','B3',-1,'1','RSUD X','2026-03-02 09:30:59'), ('ACH','2026-03-02','received','P/1','X1','B3',5,'5','SUPPLIER','2026-03-02 16:00')`);
    const moves = (await trace(pool, "all")).batches.find((b) => b.no === "B3")!.moves;
    expect(moves.map((m) => [m.doc, m.time])).toEqual([["P/1", "16:00"], ["F/one", "09:30"], ["F/two", "14:05"], ["F/late", undefined]]);
  });

  it("follows a delivery note to Amplas through Medan's books", async () => {
    const moves = (await trace(pool, "all")).batches.find((b) => b.no === "B2")!.moves;
    expect(moves.map((m) => [m.from, m.to, m.qty, m.arrived])).toEqual([["ACH", "AMP", 6, "2026-02-03"], ["ACH", "AMP", 1, "2026-02-06"], ["ACH", "MDN", 2, "2026-02-08"]]);
  });

  it("takes a receipt under another number for the delivery note with the same goods, once", async () => {
    await pool.query(`insert into transaction_movement (branch_id, movement_date, movement_type, document_no, product_id, batch_id, expiry_date, movement_qty, partner_name, partner_branch_id) values
      ('MDN','2026-04-01','transfer_out','SJ/9','X1','C1','2030-01-31',-5,'ALEXA BALI','DPS'), ('MDN','2026-04-01','transfer_out','SJ/9','X1','C2','2030-01-31',-7,'ALEXA BALI','DPS'),
      ('DPS','2026-04-03','received','JAKARTA-1','X1','C1 / 01-2030','2030-01-01',5,'JKT-IDR',null), ('DPS','2026-04-03','received','JAKARTA-1','X1','C2 ( JAN 30 )','2030-01-31',7,'JKT-IDR',null),
      ('MDN','2026-04-01','transfer_out','SJ/10','X1','C3','2030-01-31',-4,'ALEXA BALI','DPS'), ('DPS','2026-04-02','received','P/7','X1','C3','2030-01-31',4,'A SUPPLIER',null), -- bought, not ours
      ('MDN','2026-04-01','transfer_out','SJ/11','X1','C4','2030-01-31',-3,'ALEXA BALI','DPS'), ('DPS','2026-04-02','transfer_in','A','X1','C4','2030-01-31',3,'MDN-IDR','MDN'), ('DPS','2026-04-03','transfer_in','B','X1','C4','2030-01-31',3,'MDN-IDR','MDN')`); // either could be it
    const t = await trace(pool, "all"), of = (no: string) => t.batches.find((b) => b.no === no)!.moves.map((m) => [m.kind, m.qty, m.arrived, m.booked, m.unbooked]);
    expect(of("C1")).toEqual([["transferred", 5, "2026-04-03", "JAKARTA-1", undefined]]);
    expect(of("C2")).toEqual([["transferred", 7, "2026-04-03", "JAKARTA-1", undefined]]);
    expect(of("C3")).toEqual([["transferred", 4, undefined, undefined, true], ["received", 4, undefined, undefined, undefined]]);
    expect(of("C4")).toEqual([["transferred", 3, undefined, undefined, true]]);
  });

  it("joins batch names that differ by the expiry only when the expiry agrees", async () => {
    await pool.query(`insert into transaction_inventory values ('ACH','X1','D1','2030-01-31',2), ('MDN','X1','D1 / 01-2030','2030-01-01',3), ('DPS','X1','D1 (JAN 30)','2030-01-30',4), ('DPS','X1','D1 ( MAR 32 )','2032-03-31',9), ('DPS','X1','D1 (RUSAK)','2030-01-31',1)`);
    const d = (await trace(pool, "all")).batches.filter((b) => b.no.startsWith("D1")).map((b) => [b.no, b.recorded]);
    expect(Object.fromEntries(d)).toEqual({ D1: { ACH: 2, MDN: 3, DPS: 4 }, "D1 ( MAR 32 )": { DPS: 9 }, "D1 (RUSAK)": { DPS: 1 } });
  });

  it("gives a person only their branches, and nothing without any", async () => {
    const t = await trace(pool, ["ACH"]);
    expect(t.batches.flatMap((b) => b.moves).every((m) => m.from === "ACH" || m.to === "ACH")).toBe(true);
    expect(t.batches.flatMap((b) => [...Object.keys(b.stock!), ...Object.keys(b.recorded)]).every((id) => id === "ACH")).toBe(true);
    expect((await trace(pool, [])).batches).toEqual([]);
  });
});
