// Needs a PostgreSQL database it may create a schema in: set DASHBOARD_TEST_DATABASE_URL, otherwise these tests are skipped
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import * as pages from "./pages.ts";
import type { User } from "./pages.ts";
import * as trace from "./trace.ts";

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
  const schemaName = `dash_trace_${randomUUID().slice(0, 8)}`, B = (n: number) => `${n}`.padStart(12, "0"), ask = { day: "2026-01-05", branch: null, place: null, kinds: trace.KINDS, statuses: trace.STATUSES };
  const today = async (off = 0) => (await pool.query("select (current_date + $1::int)::text as d", [off])).rows[0].d as string;
  beforeAll(async () => {
    const admin = new pg.Pool({ connectionString: url });
    await admin.query(`create schema ${schemaName}`);
    await admin.end();
    pool = new pg.Pool({ connectionString: url, options: `-c search_path=${schemaName}` });
    // the clean tables as amhinsight-database makes them (database/trace.sql, with its own tests)
    await pool.query(`
      create table trace_place (id text primary key, name text, kind text, city text, lat float8, lng float8, branch text, type text);
      insert into trace_place values ('ACH','Aceh','branch','Aceh',5.5,95.3,null,null), ('AMP','Medan (Amplas)','warehouse','Medan',3.5,98.7,null,null), ('DPS','Bali','branch','Bali',-8.6,115.2,null,null),
        ('O7','RSUD X','outlet','Banda Aceh',5.5,95.3,'ACH','Hospital'), ('O8','Clinic 100%','outlet','Denpasar',-8.6,115.2,'DPS','Clinic'), ('C-ACH-2','Abroad','unmapped','',0,0,'ACH','Other'), ('S-Jakarta','Jakarta','principal','',0,0,null,null), ('JKT','Jakarta','warehouse','Jakarta',-6.1,106.8,null,null);
      create table trace_batch (id text primary key, name text, no text, expiry date, find text, unit text);
      insert into trace_batch select id, name, no, expiry, lower(name || ' ' || no), case name when 'Gauze' then 'rol' end from (values ('${B(1)}','Gauze','B1',current_date - 1), ('${B(2)}','Gauze','B90',current_date + 90), ('${B(3)}','Mask','B91',current_date + 91), ('${B(4)}','Mask','No batch',null), ('${B(5)}','Tube','B5',null), ('${B(6)}','Sonde','B6',null), ('${B(7)}','Cup','B7',null), ('${B(8)}','Cup','B8',null)) v(id, name, no, expiry);
      create table trace_stock (batch text, branch text, stock float8, recorded float8);
      insert into trace_stock values ('${B(1)}','AMP',4,0), ('${B(1)}','ACH',4,5), ('${B(2)}','ACH',0,3), ('${B(2)}','DPS',0,1), ('${B(3)}','ACH',2,2);
      create table trace_move (id int primary key, pos int, batch text, day date, kind text, qty float8, from_id text, to_id text, from_branch text, to_branch text, doc text, time text, arrived date, booked text, got float8, memo text, twin text);
      insert into trace_move values
        (1,1,'${B(1)}','2022-01-01','opening',2,'','AMP',null,'AMP','',null,null,null), (2,2,'${B(1)}','2026-01-05','received',9,'S-Jakarta','AMP',null,'AMP','P/9',null,null,null),
        (3,5,'${B(1)}','2026-01-05','transferred',5,'AMP','ACH','AMP','ACH','SJ/1',null,'2026-01-06','JKT-1'), (4,3,'${B(1)}','2026-01-05','delivered',1,'ACH','O7','ACH','ACH','F/1','09:30',null,null),
        (5,4,'${B(3)}','2026-01-05','returned',3,'O8','DPS','DPS','DPS','R/1','10:00',null,null), (6,6,'${B(4)}','2026-01-05','delivered',7,'ACH','C-ACH-2','ACH','ACH','F/2',null,null,null),
        (7,7,'${B(4)}',current_date - 15,'transferred',4,'AMP','DPS','AMP','DPS','SJ/late',null,null,null), (8,8,'${B(4)}',current_date - 14,'transferred',6,'AMP','DPS','AMP','DPS','SJ/way',null,null,null),
        (10,10,'${B(5)}',current_date - 3,'transferred',2,'JKT','DPS','JKT','DPS','DO/1',null,null,null), (11,11,'${B(5)}',current_date - 2,'transferred',1,'DPS','JKT','DPS','JKT','F/3',null,null,null),
        (9,9,'${B(4)}',current_date + 1,'delivered',1,'ACH','O7','ACH','ACH','F/typo',null,null,null),
        (12,12,'${B(1)}','2026-01-05','booked',2,'AMP','','AMP',null,'R/9',null,null,null), (13,13,'${B(1)}','2026-01-05','adjusted',1,'ACH','','ACH',null,'ADJ/1',null,null,null),
        (14,14,'${B(6)}','2026-01-05','adjusted',1,'ACH','','ACH',null,'A/1',null,null,null), (15,15,'${B(6)}','2026-01-05','adjusted',1,'ACH','','ACH',null,'A/2',null,null,null), (16,16,'${B(6)}','2026-01-05','adjusted',1,'','ACH',null,'ACH','A/3',null,null,null), (17,17,'${B(6)}','2026-01-05','adjusted',1,'ACH','','ACH',null,'A/4',null,null,null), (18,18,'${B(6)}','2026-01-05','adjusted',1,'ACH','','ACH',null,'ADJ/EXP-ACH/26-1',null,null,null);
      update trace_move set got = 6 where id = 3; update trace_move set memo = 'EXP' where id = 13;
      update trace_move set memo = (array['Adj pemusnahan barang', 'Tukar guling karena barang ED', 'Barang rusak'])[id - 13] where id in (14, 15, 16);
      insert into trace_move values (19,19,'${B(7)}','2026-01-05','transferred',3,'AMP','ACH','AMP','ACH','TF/20',null,'2026-01-07',null,0,null,'${B(8)}'), (20,20,'${B(8)}','2026-01-05','booked',3,'AMP','ACH','AMP','ACH','TF/20',null,'2026-01-07',null,null,null,'${B(7)}');
      update trace_move set day = '2026-01-06' where id in (19, 20);`);
  });
  afterAll(async () => {
    await pool.query(`drop schema ${schemaName} cascade`);
    await pool.end();
  });

  it("opens with the days there are and our own places, and hides a day still to come", async () => {
    const s = await trace.start(pool, "all");
    expect(s).toMatchObject({ first: "2026-01-05", last: await today(-2), empty: false });
    expect(s.branches.map((p) => p.id)).toEqual(["ACH", "DPS", "JKT", "AMP"]);
    expect((await trace.day(pool, "all", { ...ask, day: await today(1) }))!.rows).toEqual([]);
  });

  it("answers a day in the order it was typed in, with its counts and what each place moved", async () => {
    const d = (await trace.day(pool, "all", ask))!;
    expect(d.rows.map((r) => r.m.doc)).toEqual(["F/1", "R/1", "SJ/1", "F/2"]);
    expect(d.rows[2]).toEqual({ id: "3", b: { id: B(1), name: "Gauze", no: "B1", expiry: await today(-1), unit: "rol", status: "Expired" }, m: { day: "2026-01-05", kind: "transferred", qty: 5, from: "AMP", to: "ACH", doc: "SJ/1", arrived: "2026-01-06", booked: "JKT-1", got: 6 } });
    expect([d.counts, d.branches]).toEqual([{ delivered: 2, transferred: 1, returned: 1 }, { ACH: 3, AMP: 1, DPS: 1 }]);
    expect(d.places.find((p) => p.id === "ACH")!.sum).toEqual({ in: 5, out: 8, way: 0 }); // with what went to a customer without a position, as on the place's own card
    expect(d.warn).toHaveLength(3);
    expect(d.warn).toEqual(expect.arrayContaining([{ at: "ACH", status: "Expired", n: 1 }, { at: "ACH", status: "Expiring", n: 1 }, { at: "DPS", status: "Expiring", n: 1 }]));
  });

  it("filters in the query, and counts the kinds before they are filtered", async () => {
    const d = (await trace.day(pool, "all", { ...ask, branch: "ACH", kinds: ["delivered"], statuses: ["Expired"] }))!;
    expect([d.rows.map((r) => r.m.doc), d.counts, d.branches.DPS, d.warn]).toEqual([["F/1"], { delivered: 1, transferred: 1 }, 1, [{ at: "ACH", status: "Expired", n: 1 }]]);
  });

  it("answers one place's day with its units and the stock that needs action, the first to act on first", async () => {
    const d = (await trace.day(pool, "all", { ...ask, place: "ACH" }))!;
    expect(d.place).toMatchObject({ batches: 2, in: 5, out: 8 });
    expect(d.place!.held.map((h) => [h.b.no, h.qty])).toEqual([["B90", 3], ["B1", 5]]);
    expect(await trace.day(pool, "all", { ...ask, place: "C-ACH-2" })).toBeNull();
    expect(await trace.day(pool, "all", { ...ask, place: "nowhere" })).toBeNull();
  });

  it("answers a batch's whole life, with its stock and what is on its way", async () => {
    const b = (await trace.batch(pool, "all", B(1)))!, way = (await trace.batch(pool, "all", B(4)))!;
    expect(b.rows.map((r) => r.m.kind)).toEqual(["opening", "received", "transferred", "delivered", "booked", "writeoff"]);
    expect((await trace.batch(pool, "all", B(6)))!.rows.map((r) => r.m.kind)).toEqual(["writeoff", "adjusted", "adjusted", "adjusted", "writeoff"]); // destroyed; a swap; coming in; no keterangan; numbered as expired
    expect(b.rows.at(-1)!.m).toMatchObject({ doc: "ADJ/1", memo: "EXP" });
    expect(b.rows.map((r) => r.m.stock)).toEqual([undefined, undefined, undefined, undefined, [6, 4], [-1, -2]]); // Amplas had 2, got 9 and sent 5; Aceh gave before its 6 arrived
    expect([b.onHand, b.moved, b.openings, b.own.sort()]).toEqual([8, 4, 1, ["ACH", "AMP", "O7"]]);
    expect([b.sourced, (await trace.batch(pool, ["ACH"], B(1)))!.sourced, way.sourced]).toEqual([true, true, false]); // Aceh does not see the receipt at Amplas, but there is one
    expect(b.stock).toEqual([{ at: "ACH", qty: 4, recorded: 5 }, { at: "AMP", qty: 4, recorded: 0 }]);
    expect(way.rows.map((r) => [r.m.doc, !!r.m.unbooked])).toEqual([["F/2", false], ["SJ/late", true], ["SJ/way", false]]);
    expect([way.transit, way.ways, way.stock.map((s) => s.at)]).toEqual([6, [{ from: "AMP", to: "DPS", qty: 6 }], ["AMP", "DPS"]]);
    expect(way.places.find((p) => p.id === "DPS")!.sum).toEqual({ in: 0, out: 0, way: 6 }); // what was never booked in did not come in
    expect(b.places.map((p) => [p.id, p.sum && p.sum.in - p.sum.out])).toEqual(expect.arrayContaining([["ACH", 4], ["AMP", 4]])); // in less out is the stock
    expect(await trace.batch(pool, "all", B(99))).toBeNull();
    const status = async (n: number) => (await trace.batch(pool, "all", B(n)))!.batch.status;
    expect(await Promise.all([1, 2, 3, 4].map(status))).toEqual(["Expired", "Expiring", "Active", "Active"]);
  });

  it("shows a transfer in both batches when its receiver wrote another one, and counts it once in each", async () => {
    const [out, into] = await Promise.all([7, 8].map((n) => trace.batch(pool, "all", B(n)))), sum = (v: typeof out) => Object.fromEntries(v!.places.map((p) => [p.id, [p.sum!.in, p.sum!.out]]));
    expect(out!.rows[0].m).toEqual({ day: "2026-01-06", kind: "transferred", qty: 3, from: "AMP", to: "ACH", doc: "TF/20", arrived: "2026-01-07", got: 0, gotAs: "B8" });
    expect(into!.rows[0].m).toEqual({ day: "2026-01-06", kind: "transferred", qty: 3, from: "AMP", to: "ACH", doc: "TF/20", arrived: "2026-01-07", sentAs: "B7" });
    expect([sum(out), sum(into)]).toEqual([{ AMP: [0, 3], ACH: [0, 0] }, { AMP: [0, 0], ACH: [3, 0] }]);
    expect((await trace.day(pool, "all", { ...ask, day: "2026-01-06" }))!.rows.map((r) => r.id)).toEqual(["19"]);
  });

  it("does not call Jakarta's stock zero, as it is not known", async () => {
    const b = (await trace.batch(pool, "all", B(5)))!;
    expect([b.transit, b.onHand, b.stock]).toEqual([3, 0, [{ at: "DPS", qty: 0, recorded: 0 }, { at: "JKT", qty: null, recorded: null }]]);
    expect((await trace.batch(pool, ["DPS"], B(5)))!.rows.map((r) => r.m.doc)).toEqual(["DO/1", "F/3"]); // a branch sees what Jakarta sent it
  });

  it("finds products, batches, places and documents, and takes % as it is typed", async () => {
    const of = async (q: string) => { const v = await trace.find(pool, "all", q); return [v.products.map((p) => `${p.name} ${p.n}`), v.batches.map((b) => b.no), v.places.map((p) => p.id), v.documents.map((d) => d.doc)]; };
    expect(await of(" GAUZE ")).toEqual([["Gauze 2"], [], [], []]); // the product, not each of its batches
    expect(await of("b9")).toEqual([[], ["B90", "B91"], [], []]);
    expect(await of("gauze b1")).toEqual([[], ["B1"], [], []]);
    expect(await of("%")).toEqual([[], [], ["O8"], []]);
    expect(await of("sj/")).toEqual([[], [], [], ["SJ/way", "SJ/late", "SJ/1"]]);
    expect(await of("p/9")).toEqual([[], [], [], []]); // how a batch came in is only in its lifetime
  });

  it("answers a product's batches from any one of them, in stock first, with where they are", async () => {
    const p = (await trace.product(pool, "all", B(2), false))!;
    expect(p).toMatchObject({ name: "Gauze", total: 2 });
    expect(p.batches.map((r) => [r.b.no, r.qty, r.stock.map((s) => `${s.at} ${s.qty}`).sort(), r.last])).toEqual([["B1", 8, ["Aceh 4", "Medan (Amplas) 4"], "2026-01-05"], ["B90", 0, [], null]]);
    expect(await trace.product(pool, "all", B(99), true)).toBeNull();
  });

  it("gives a person only their branches, and nothing without any", async () => {
    const d = (await trace.day(pool, ["DPS"], ask))!, b = (await trace.batch(pool, ["ACH"], B(1)))!;
    expect([d.rows.map((r) => r.m.doc), d.warn.map((w) => w.at)]).toEqual([["R/1"], ["DPS"]]);
    expect([b.rows.map((r) => r.m.doc), b.stock.map((s) => s.at), b.onHand]).toEqual([["SJ/1", "F/1", "ADJ/1"], ["ACH"], 4]);
    expect([await trace.batch(pool, ["DPS"], B(1)), await trace.day(pool, ["DPS"], { ...ask, place: "O7" })]).toEqual([null, null]);
    expect(await trace.find(pool, ["DPS"], "gauze")).toMatchObject({ products: [{ name: "Gauze", n: 1 }] });
    expect(await trace.product(pool, ["DPS"], B(2), false)).toMatchObject({ total: 1, batches: [{ b: { no: "B90" }, stock: [] }] });
    expect(await trace.product(pool, [], B(1), false)).toBeNull();
    expect((await trace.start(pool, [])).empty).toBe(true);
    expect((await trace.day(pool, [], ask))!).toMatchObject({ rows: [], warn: [], counts: {} });
    expect([await trace.batch(pool, [], B(1)), await trace.find(pool, [], "sj/")]).toEqual([null, { products: [], batches: [], places: [], documents: [] }]);
  });

  it("refuses a question that makes no sense, over HTTP too", async () => {
    const server = createApp(pool, { origins: [], admins: [], devAuth: true, data: pool, secure: false });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const get = async (path: string) => (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/trace${path}`)).status;
    const paths = ["", "/day?day=2026-01-05", `/batch/${B(1)}`, "/find?q=gauze", `/product/${B(1)}?all=1`, "/day", "/day?day=2026-02-30", "/day?day=2026-01-05&kinds=opening", "/find?q=", "/batch/1", `/batch/${B(99)}`, `/product/${B(99)}`, "/other"];
    expect(await Promise.all(paths.map(get))).toEqual([200, 200, 200, 200, 200, 400, 400, 400, 400, 404, 404, 404, 404]);
    await new Promise((done) => server.close(done));
  });
});
