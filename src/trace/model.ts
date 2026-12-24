// How Trace words and draws what the server answers, as plain functions: no counting or searching here, that is one query per click (server/trace.ts). No React, no DOM.
import type { Batch, BatchView, DayView, Found, Kind, Move, Place, PlaceKind, Row, Status } from "./types";
import { dayFull } from "../lib/days";

export type { Row };
// The map, the days and the filters cover movements between our own places. A receipt is on the map of its batch only, as a line dropping into the place, since suppliers have no position. A write-off is one too, as a line dropping out of the place. What else its books have (opening, adjusted, booked) is only in its lifetime.
export const KINDS: Kind[] = ["delivered", "transferred", "returned"];
export const STATUSES: Status[] = ["Active", "Expiring", "Expired", "Recalled"];
/** What a person must act on, the worst highest. Expired stock is not: it can no longer be sold or moved on. */
export const worry = (b: Batch) => (b.status === "Recalled" ? 2 : b.status === "Expiring" ? 1 : 0);
export const KIND_LABEL: Record<Kind, string> = { opening: "Already in stock", received: "Received", transferred: "Transferred", delivered: "Delivered", returned: "Returned", adjusted: "Stock adjusted", writeoff: "Written off", booked: "Came in, no sender record" }; // booked: one half of a transfer, the other half was not found
export const placeType = (p: Place) => p.type ?? PLACE_LABEL[p.kind];
export const PLACE_LABEL: Record<PlaceKind, string> = { principal: "Principal", branch: "Branch", outlet: "Outlet", warehouse: "Warehouse", unmapped: "Customer" };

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
export const route = (x: Index, m: Move) => !m.from || !m.to ? placeName(x, m.from || m.to) : `${placeName(x, m.from)} → ${placeName(x, m.to)}`;
/** A row of a batch's life: how it came in names where it went, as the supplier has a line of its own. */
export const lifeTitle = (x: Index, m: Move) => m.kind === "received" ? `Into ${placeName(x, m.to)}` : m.kind === "writeoff" ? placeName(x, m.from) : route(x, m);
/** Where the goods came from, for a row that brought them in. */
export const sourceOf = (x: Index, m: Move) => m.kind === "received" ? `From ${placeName(x, m.from)}` : m.kind === "opening" && m.to ? `Supplier not known, bought before ${m.day.slice(0, 4)}` : null;
/** Said when nothing in the records brought the batch in: where it is first seen among our own places. */
export const firstSeen = (x: Index, { m }: Row) => `First seen in ${placeName(x, m.kind === "returned" ? m.to : m.from || m.to)}, ${dayFull(m.day)}`;
export const hubOf = (x: Index, id: string) => x.place.get(id)?.branch ?? id;
/** Only our own places and customers with a position can be shown or opened. */
export const onMap = (x: Index, id: string) => ["branch", "warehouse", "outlet"].includes(x.place.get(id)?.kind ?? "");
/** Where a quantity is, as the server sent it, the most first: stock is never shown without its warehouse or branch. */
export const byPlace = (x: Index, q: { at: string; qty: number | null }[]) => q.filter((s) => s.qty).map((s) => `${placeName(x, s.at)} ${s.qty!.toLocaleString("en-US")}`).join(" · ");
/** What has only one end at a place of ours: nothing says where the supplier or the write-off site is. */
export const ONE_END: Kind[] = ["received", "writeoff"];
/** The part of a batch's life the map draws, oldest first: receipts, write-offs, and what went between our own places. */
export const lifeRows = (v: BatchView): Row[] => v.rows.filter((r) => ONE_END.includes(r.m.kind) || KINDS.includes(r.m.kind));
export const drawn = (x: Index, r: Row) => (r.m.kind === "received" || onMap(x, r.m.from)) && (r.m.kind === "writeoff" || onMap(x, r.m.to));
/** How often a batch moved. What a branch already had when the records begin is in its lifetime, but it is stock, not a movement. Neither is a stock adjustment. */
export const moved = (v: Pick<BatchView, "moved" | "openings" | "rows">) => v.moved ? `${v.moved.toLocaleString("en-US")} movement${v.moved === 1 ? "" : "s"}` : v.openings ? `In stock at ${v.openings} place${v.openings === 1 ? "" : "s"} on ${dayFull(v.rows[0].m.day)}` : "No movements";
/** The places the map draws: only those a shown movement touches, as there are thousands of outlets; and the open batch's (own) or the open place itself. */
export const shownPlaces = (x: Index, rows: Row[], own: string[], plc: string | null) => new Set([...rows.flatMap((r) => [r.m.from, r.m.to]), ...(plc ? [plc] : []), ...own].filter((i) => onMap(x, i)));
export const touches = (r: Row, id: string) => r.m.from === id || r.m.to === id;

// ---- find: batches, places, documents
export type Hit = { t: "Products" | "Batches" | "Places" | "Documents"; id: string; a: string; c: string; place?: Place; open: { prd?: string; bid?: string; plc?: string; mid?: string; day?: string } };
export const hitsOf = (v: Found): Hit[] => [
  ...v.products.map((p): Hit => ({ t: "Products", id: p.id, a: p.name, c: `${p.n} batch${p.n === 1 ? "" : "es"}`, open: { prd: p.id } })),
  ...v.batches.map((b): Hit => ({ t: "Batches", id: b.id, a: b.name, c: `${b.no} · ${b.status}`, open: { bid: b.id } })),
  ...v.places.map((p): Hit => ({ t: "Places", id: p.id, a: p.name, c: `${placeType(p)} · ${p.city}`, place: p, open: { plc: p.id } })),
  ...v.documents.map((d): Hit => ({ t: "Documents", id: d.id, a: d.doc, c: `${dayFull(d.day)} · ${d.b.name}`, open: { bid: d.b.id, mid: d.id, day: d.day } })),
];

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

/** One entry per document, with every product on it. What of it is still on its way is an entry of its own. */
export function notes(rows: Row[]): Row[][] {
  const out = new Map<string, Row[]>();
  for (const r of rows) { const key = [r.m.kind, r.m.from, r.m.to, r.m.doc, transit(r.m)].join(), g = out.get(key); if (g) g.push(r); else out.set(key, [r]); }
  return [...out.values()];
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
