// How Trace words and draws what the server answers, as plain functions: no counting or searching here, that is one query per click (server/trace.ts). No React, no DOM.
import type { Batch, BatchView, DayView, Found, Kind, Move, Place, PlaceKind, Row, Status } from "./types";

export type { Row };
// The map, the days and the filters cover movements between our own places. How a batch came in (opening, received) is only in its lifetime, as suppliers have no position.
export const KINDS: Kind[] = ["delivered", "transferred", "returned"];
export const STATUSES: Status[] = ["Active", "Expiring", "Expired", "Recalled"];
/** What a person must act on, the worst highest. Expired stock is not: it can no longer be sold or moved on. */
export const worry = (b: Batch) => (b.status === "Recalled" ? 2 : b.status === "Expiring" ? 1 : 0);
export const KIND_LABEL: Record<Kind, string> = { opening: "Already in stock", received: "Received", transferred: "Transferred", delivered: "Delivered", returned: "Returned" };
export const placeType = (p: Place) => p.type ?? PLACE_LABEL[p.kind];
export const PLACE_LABEL: Record<PlaceKind, string> = { principal: "Principal", branch: "Branch", outlet: "Outlet", warehouse: "Warehouse", unmapped: "Customer" };

// ---- days (UTC dates as yyyy-mm-dd, so they compare as strings)
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], WDL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const at = (s: string) => new Date(s + "T00:00:00Z");
export const addDay = (s: string, n: number) => { const t = at(s); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
export const daysFrom = (a: string, b: string) => Math.round((+at(b) - +at(a)) / 864e5);
export const weekday = (s: string) => at(s).getUTCDay();
export const dayShort = (s: string) => `${at(s).getUTCDate()} ${MON[at(s).getUTCMonth()]}`;
export const dayFull = (s: string) => `${dayShort(s)} ${at(s).getUTCFullYear()}`;
export const weekdayLong = (s: string) => WDL[weekday(s)];
export const dayLabel = (s: string, yesterday: string) => (s === yesterday ? `Yesterday · ${dayShort(s)}` : `${WD[weekday(s)]} ${dayFull(s)}`);
export const today = () => new Date().toISOString().slice(0, 10);
export const fmtDay = (s: string) => `${s.slice(8)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
// "dd/mm/yyyy" typed by the person to a real day, or null
export function parseDay(t: string) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t); if (!m) return null;
  const s = `${m[3]}-${m[2]}-${m[1]}`;
  return !isNaN(+at(s)) && at(s).toISOString().slice(0, 10) === s ? s : null;
}

// ---- one answer of the server, as the page and the map show it
export type Index = { place: Map<string, Place> };
export const transit = (m: Move) => m.kind === "transferred" && !m.arrived && !m.unbooked;
/** What was asked: the day with its filters, one place's day, or one batch. */
export type Ask = { day: string; hub: string | null; kinds: Set<Kind>; stat: Set<Status>; plc: string | null; bid: string | null };
export const askPath = (a: Ask) => a.bid ? `/batch/${encodeURIComponent(a.bid)}` : `/day?${new URLSearchParams({ day: a.day, ...(a.hub && { branch: a.hub }), ...(a.plc && { place: a.plc }), ...(a.kinds.size < KINDS.length && { kinds: [...a.kinds].join() }), ...(a.stat.size < STATUSES.length && { statuses: [...a.stat].join() }) })}`;
/** list: what the map and the lists show, a batch's newest first; the rail on the page reads all of it oldest first. */
export type Shown = Index & { ask: Ask; list: Row[]; day: DayView | null; life: BatchView | null; b: Batch | null };
export function shownOf(ask: Ask, v: DayView | BatchView): Shown {
  const place = new Map(v.places.map((p) => [p.id, p])), life = "batch" in v ? v : null;
  return { ask, place, life, day: life ? null : (v as DayView), b: life?.batch ?? null, list: life ? lifeRows(life).reverse() : v.rows };
}
export const placeName = (x: Index, id: string) => x.place.get(id)?.name ?? id;
export const route = (x: Index, m: Move) => m.kind === "opening" ? placeName(x, m.to) : `${placeName(x, m.from)} → ${placeName(x, m.to)}`;
export const hubOf = (x: Index, id: string) => x.place.get(id)?.branch ?? id;
/** Only our own places and customers with a position can be shown or opened. */
export const onMap = (x: Index, id: string) => ["branch", "warehouse", "outlet"].includes(x.place.get(id)?.kind ?? "");
/** Where a quantity is, as the server sent it, the most first: stock is never shown without its warehouse or branch. */
export const byPlace = (x: Index, q: { at: string; qty: number | null }[]) => q.filter((s) => s.qty).map((s) => `${placeName(x, s.at)} ${s.qty!.toLocaleString("en-US")}`).join(" · ");
/** The part of a batch's life between our own places, oldest first. */
export const lifeRows = (v: BatchView): Row[] => v.rows.filter((r) => KINDS.includes(r.m.kind));
export const drawn = (x: Index, r: Row) => onMap(x, r.m.from) && onMap(x, r.m.to);
/** How often a batch moved. What a branch already had when the records begin is in its lifetime, but it is stock, not a movement. Without any it does not say that nothing moved: adjustments, for one, are not sent. */
export const moved = (v: Pick<BatchView, "moved" | "openings" | "rows">) => v.moved ? `${v.moved.toLocaleString("en-US")} movement${v.moved === 1 ? "" : "s"}` : v.openings ? `In stock at ${v.openings} place${v.openings === 1 ? "" : "s"} on ${dayFull(v.rows[0].m.day)}` : "No movements";
/** The places the map draws: only those a shown movement touches, as there are thousands of outlets; and the open batch's (own) or the open place itself. */
export const shownPlaces = (x: Index, rows: Row[], own: string[], plc: string | null) => new Set([...rows.flatMap((r) => [r.m.from, r.m.to]), ...(plc ? [plc] : []), ...own].filter((i) => onMap(x, i)));
export const touches = (r: Row, id: string) => r.m.from === id || r.m.to === id;

// ---- find: batches, places, documents
export type Hit = { t: "Batches" | "Places" | "Documents"; id: string; a: string; c: string; place?: Place; open: { bid?: string; plc?: string; mid?: string; day?: string } };
export const hitsOf = (v: Found): Hit[] => [
  ...v.batches.map((b): Hit => ({ t: "Batches", id: b.id, a: b.name, c: `${b.no} · ${b.status}`, open: { bid: b.id } })),
  ...v.places.map((p): Hit => ({ t: "Places", id: p.id, a: p.name, c: `${placeType(p)} · ${p.city}`, place: p, open: { plc: p.id } })),
  ...v.documents.map((d): Hit => ({ t: "Documents", id: d.id, a: d.doc, c: `${dayFull(d.day)} · ${d.b.name}`, open: { bid: d.b.id, mid: d.id, day: d.day } })),
].slice(0, 12);

/** One step of a replay: a movement, with how much went that way then; without a row, all that has no time. */
export type Step = { row?: Row; qty?: number; time?: string };
/** A day as it is played: one step per route and entry time. Movements without a time come together at the end, as nothing says in which order they went. One that is not on the map takes the place of the next that is. */
export function daySteps(x: Index, rows: Row[]) {
  const ix = new Map<string, number>(), at = new Map<string, number>(), steps: Step[] = [];
  for (const r of [...rows].sort((a, c) => (a.m.time ?? "99").localeCompare(c.m.time ?? "99"))) {
    const { m } = r, key = m.time ? [m.time, m.from, m.to, m.kind, transit(m)].join() : "", i = at.get(key) ?? steps.length;
    ix.set(r.id, i); if (!drawn(x, r)) continue;
    if (i === steps.length) { at.set(key, i); steps.push(m.time ? { row: r, qty: 0, time: m.time } : {}); }
    if (m.time) steps[i].qty! += m.qty;
  }
  return { ix, steps };
}

// ---- the lines on the map: movements of one kind between the same two places share one, as a delivery note often holds dozens of products
export type Lane = Row & { ids: Set<string> };
export function lanes(rows: Row[], each = false): Lane[] {
  const out = new Map<string, Lane>();
  for (const r of rows) {
    const key = each ? r.id : [r.m.from, r.m.to, r.m.kind, transit(r.m)].join(), l = out.get(key);
    if (l) { l.ids.add(r.id); l.m.qty += r.m.qty; } else out.set(key, { ...r, m: { ...r.m }, ids: new Set([r.id]) });
  }
  return [...out.values()];
}
