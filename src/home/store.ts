import { useEffect, useSyncExternalStore } from "react";
import type { RemoteContext } from "../contract";
import { request } from "../api";
import { DEFAULT, doc, load, type Home, type Page } from "./layout";

// The workspace's pages, kept on the dashboard's own server (ADR-001). Home, Landing and Library read and change them through useHome();
// every change is saved to the server after a short pause, one page at a time.
export const API: string = import.meta.env.VITE_DASHBOARD_API ?? (import.meta.env.DEV ? "http://127.0.0.1:3101" : "");
export const signInUrl = () => `${API}/auth/login?return=${encodeURIComponent(location.href)}`;
const LEGACY = "amh-dashboard:home"; // the browser-only layout this replaces

export type Me = { sub: string; name: string; admin: boolean };
type State = { home: Home | null; me: Me | null; status: "loading" | "ready" | "error"; save: "idle" | "saving" | "error" | "conflict" };

let s: State = { home: null, me: null, status: "loading", save: "idle" };
let ctx: RemoteContext | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let chain: Promise<void> = Promise.resolve();
const saved = new Map<string, string>(); // page id -> what the server holds (document and scope), to know what changed
const subs = new Set<() => void>();
const set = (p: Partial<State>) => { s = { ...s, ...p }; subs.forEach((f) => f()); };
const key = (p: Page) => JSON.stringify([doc(p), p.scope ?? "personal"]);

const call = (path: string, init: RequestInit = {}) =>
  request(ctx!, API + path, { credentials: "include", ...init, headers: { "content-type": "application/json" } });

export function setHome(next: Home | ((h: Home) => Home)) {
  if (!s.home || s.status !== "ready") return;
  const h = typeof next === "function" ? next(s.home) : next;
  // A page gets its id here, in the browser, so a create that is retried cannot make two pages
  set({ home: { ...h, pages: h.pages.map((p) => (p.id ? p : { ...p, id: crypto.randomUUID() })) } });
  schedule();
}

// Server fields of a saved page go back into the page by id, so an edit made while the save ran is kept
const patch = (id: string, row: Page) =>
  set({ home: s.home && { ...s.home, pages: s.home.pages.map((p) => (p.id === id ? { ...p, version: row.version, scope: row.scope, owner: row.owner, mine: row.mine, canEdit: row.canEdit } : p)) } });

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(flush, 800);
  // Leaving with a save pending saves first, and asks only if that fails
  ctx?.beforeLeave(async () => { await flush(); return s.save === "idle"; });
}

export function flush() {
  clearTimeout(timer);
  timer = undefined;
  return (chain = chain.then(run));
}

async function run() {
  if (!s.home || s.status !== "ready" || s.save === "conflict") return;
  set({ save: "saving" });
  try {
    for (const p of s.home.pages) {
      const id = p.id!, k = key(p), was = saved.get(id);
      if (p.canEdit === false || was === k) continue;
      const body = JSON.stringify(was === undefined ? { id, doc: doc(p), scope: p.scope } : { doc: doc(p), version: p.version, scope: p.scope });
      const row = (await (await call(was === undefined ? "/api/pages" : `/api/pages/${id}`, { method: was === undefined ? "POST" : "PUT", body })).json()) as Page;
      saved.set(id, k);
      patch(id, row);
    }
    for (const id of [...saved.keys()]) {
      if (s.home.pages.some((p) => p.id === id)) continue;
      await call(`/api/pages/${id}`, { method: "DELETE" });
      saved.delete(id);
    }
    set({ save: "idle" });
    if (!timer) ctx?.beforeLeave(null);
  } catch (e) {
    set({ save: (e as { status?: number }).status === 409 ? "conflict" : "error" });
  }
}

export async function reload() {
  set({ status: "loading", save: "idle" });
  try {
    const [me, rows] = await Promise.all([call("/api/me").then((r) => r.json() as Promise<Me>), call("/api/pages").then((r) => r.json() as Promise<Page[]>)]);
    saved.clear();
    rows.forEach((r) => saved.set(r.id!, key(r)));
    let pages = rows;
    // First time here: the pages this browser held before the server existed, or the defaults, become the person's own
    if (!rows.length) {
      let old: string | null = null;
      try { old = localStorage.getItem(LEGACY); localStorage.removeItem(LEGACY); } catch { /* private mode */ }
      pages = (old ? load(old) : DEFAULT).pages;
    }
    set({ me, status: "ready", home: { pi: 0, pages } });
    if (!rows.length) setHome((h) => h);
  } catch {
    set({ status: "error" });
  }
}

const sub = (f: () => void) => (subs.add(f), () => subs.delete(f));
export const useStatus = () => useSyncExternalStore(sub, () => s);

export function useServer(context: RemoteContext) {
  ctx = context; // always the latest; its functions do not change between routes
  useEffect(() => {
    s = { home: null, me: null, status: "loading", save: "idle" };
    saved.clear();
    reload();
    return () => { clearTimeout(timer); timer = undefined; ctx?.beforeLeave(null); };
  }, [context.signal]);
  return useStatus();
}

export const useHome = () => [useSyncExternalStore(sub, () => s.home!), setHome] as const;
