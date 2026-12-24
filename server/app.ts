import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import * as pages from "./pages.ts";
import * as trace from "./trace.ts";
import { HttpError, type User } from "./pages.ts";

export type Config = {
  origins: string[]; // exact browser origins allowed to call the API with cookies (amh, and the dev shell)
  admins: string[]; // subs of people who may publish pages to everyone
  devAuth: boolean; // shortcut: sign-in is a name form, for development only; real sign-in is authentik (ADR-001) and is not built yet
  data?: Pool; // the nightly load's tables, read only (ADR-002)
  secure: boolean; // Secure cookies, on whenever the server is served over HTTPS
};

const COOKIE = "dashboard_session", DAY = 24 * 3600;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const scopeOk = (s: unknown) => s === undefined || s === "global" || s === "personal";

async function text(req: IncomingMessage) {
  let size = 0;
  const parts: Buffer[] = [];
  for await (const p of req) {
    if ((size += p.length) > 1_000_000) throw new HttpError(413);
    parts.push(p);
  }
  return Buffer.concat(parts).toString();
}
const json = async (req: IncomingMessage) => {
  try { return JSON.parse((await text(req)) || "null"); } catch (e) { throw e instanceof HttpError ? e : new HttpError(400); }
};

// One click in Trace is one of these, and one query
function traceView(data: Pool, scope: trace.Scope, path: string, q: URLSearchParams) {
  if (!path) return trace.start(data, scope);
  if (path === "/find") {
    const words = q.get("q")?.trim() ?? "";
    if (!words || words.length > 100) throw new HttpError(400);
    return trace.find(data, scope, words);
  }
  if (path === "/day") {
    const day = q.get("day") ?? "", among = (name: string, all: string[]) => { const v = q.get(name)?.split(",") ?? all; if (v.some((s) => !all.includes(s))) throw new HttpError(400); return v; };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || isNaN(+new Date(day)) || new Date(day).toISOString().slice(0, 10) !== day) throw new HttpError(400);
    return trace.day(data, scope, { day, branch: q.get("branch"), place: q.get("place"), kinds: among("kinds", trace.KINDS), statuses: among("statuses", trace.STATUSES) });
  }
  const one = /^\/(batch|product)\/([0-9a-f]{12})$/.exec(path);
  if (!one) throw new HttpError(404);
  return one[1] === "batch" ? trace.batch(data, scope, one[2]) : trace.product(data, scope, one[2], q.has("all"));
}

export function createApp(pool: Pool, cfg: Config) {
  const send = (res: ServerResponse, status: number, body?: unknown, headers: Record<string, string | string[]> = {}) => {
    res.writeHead(status, { "cache-control": "no-store", ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers });
    res.end(body === undefined ? undefined : JSON.stringify(body));
  };
  // Only a page on an allowed origin is a place to send someone back to
  const back = (to: string | null) => {
    try { const u = new URL(to ?? ""); if (cfg.origins.includes(u.origin)) return u.href; } catch { /* fall through */ }
    return cfg.origins[0];
  };

  async function user(req: IncomingMessage): Promise<User> {
    const id = /(?:^|;\s*)dashboard_session=([\w-]+)/.exec(req.headers.cookie ?? "")?.[1];
    const { rows } = id ? await pool.query<{ sub: string; name: string }>("select sub, name from sessions where id_hash = $1 and expires_at > now()", [hash(id)]) : { rows: [] };
    // shortcut: in development nobody has to sign in; a request without a session is the default dev person. Remove with devAuth when authentik sign-in exists
    const row = rows[0] ?? (cfg.devAuth ? { sub: subOf("Root"), name: "Root" } : undefined);
    if (!row) throw new HttpError(401);
    return { ...row, admin: cfg.admins.includes(row.sub) };
  }
  const subOf = (name: string) => `dev-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
  async function signIn(res: ServerResponse, name: string, to: string) {
    const sub = subOf(name);
    const id = randomBytes(32).toString("base64url");
    await pool.query("delete from sessions where expires_at < now()");
    await pool.query("insert into sessions (id_hash, sub, name, expires_at) values ($1, $2, $3, now() + make_interval(secs => $4))", [hash(id), sub, name, DAY]);
    send(res, 303, undefined, { location: to, "set-cookie": `${COOKIE}=${id}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${DAY}${cfg.secure ? "; Secure" : ""}` });
  }

  async function route(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? "/", "http://x"), method = req.method ?? "GET", path = url.pathname.replace(/\/$/, "");
    const origin = req.headers.origin;
    if (origin && cfg.origins.includes(origin)) {
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("access-control-allow-credentials", "true");
      res.setHeader("vary", "Origin");
    }
    if (method === "OPTIONS") return send(res, 204, undefined, { "access-control-allow-methods": "GET, POST, PUT, DELETE", "access-control-allow-headers": "content-type" });
    if (path === "/health") return send(res, 200, { ok: true });

    if (path === "/auth/login" && method === "GET") {
      if (!cfg.devAuth) return send(res, 501, {});
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      return res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Sign in</title>
<form method="post" action="/auth/dev" style="font:16px system-ui;max-width:320px;margin:15vh auto;display:grid;gap:12px">
<h1 style="font-size:20px;margin:0">Development sign-in</h1><label>Name<br><input name="name" required maxlength="40" autofocus style="width:100%;font:inherit;padding:8px"></label>
<input type="hidden" name="return" value="${esc(back(url.searchParams.get("return")))}"><button style="font:inherit;padding:8px">Sign in</button></form>`);
    }
    if (path === "/auth/dev" && method === "POST") {
      if (!cfg.devAuth) throw new HttpError(404);
      const form = new URLSearchParams(await text(req));
      const name = (form.get("name") ?? "").trim().slice(0, 40);
      if (!name) throw new HttpError(400);
      return signIn(res, name, back(form.get("return")));
    }

    if (!path.startsWith("/api/")) throw new HttpError(404);
    // Cookies travel cross-origin, so a change must come from a page on an allowed origin
    if (method !== "GET" && (!origin || !cfg.origins.includes(origin))) throw new HttpError(403);
    const u = await user(req);

    if (path === "/api/me" && method === "GET") return send(res, 200, u);
    if (path === "/api/logout" && method === "POST") {
      await pool.query("delete from sessions where sub = $1", [u.sub]);
      return send(res, 204, undefined, { "set-cookie": `${COOKIE}=; HttpOnly; Path=/; Max-Age=0` });
    }
    if (/^\/api\/trace(\/|$)/.test(path) && method === "GET") {
      if (!cfg.data) throw new HttpError(404);
      const scope: trace.Scope = cfg.devAuth ? "all" : []; // shortcut: nobody's branches are known yet, so outside development everyone gets nothing; read them from amh when it sends them
      const view = await traceView(cfg.data, scope, path.slice("/api/trace".length), url.searchParams);
      if (!view) throw new HttpError(404);
      const body = await promisify(gzip)(JSON.stringify(view));
      res.writeHead(200, { "cache-control": "no-store", "content-type": "application/json", "content-encoding": "gzip" });
      return res.end(body);
    }
    if (path === "/api/pages" && method === "GET") return send(res, 200, await pages.list(pool, u));
    if (path === "/api/pages" && method === "POST") {
      const b = await json(req);
      if (!UUID.test(b?.id) || !scopeOk(b.scope)) throw new HttpError(400);
      return send(res, 201, await pages.create(pool, u, b.id, b.doc, b.scope));
    }
    const m = /^\/api\/pages\/([^/]+)(\/shares)?$/.exec(path);
    if (m && UUID.test(m[1])) {
      if (!m[2] && method === "PUT") {
        const b = await json(req);
        if (!Number.isInteger(b?.version) || !scopeOk(b.scope)) throw new HttpError(400);
        return send(res, 200, await pages.update(pool, u, m[1], b.doc, b.version, b.scope));
      }
      if (!m[2] && method === "DELETE") {
        await pages.remove(pool, u, m[1]);
        return send(res, 204);
      }
      if (m[2] && method === "PUT") {
        const b = await json(req);
        if (!Array.isArray(b?.subs) || b.subs.length > 50 || b.subs.some((s: unknown) => typeof s !== "string" || !s || s.length > 100)) throw new HttpError(400);
        return send(res, 200, { subs: await pages.setShares(pool, u, m[1], b.subs) });
      }
    }
    throw new HttpError(404);
  }

  return createServer((req, res) => {
    route(req, res).catch((e) => {
      if (!(e instanceof HttpError)) console.error(e);
      // The reply never carries the cause, only the status
      if (!res.headersSent) send(res, e instanceof HttpError ? e.status : 500, {});
    });
  });
}
