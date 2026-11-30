// Needs a PostgreSQL database it may create a schema in: set DASHBOARD_TEST_DATABASE_URL, otherwise these tests are skipped
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import * as pages from "./pages.ts";
import type { User } from "./pages.ts";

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
