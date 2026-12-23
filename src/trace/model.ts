// What the Trace screen shows, as plain functions over TraceData: the day's movements, or one batch's whole life. No React, no DOM.
import { onHand, type Batch, type Kind, type Move, type Place, type PlaceKind, type Status, type TraceData } from "../library/port/traceabilitySample";

export { onHand };
// The map, the days and the filters cover movements between our own places. How a batch came in (opening, received) is only in its lifetime, as suppliers have no position; there is no data for disposed yet.
export const KINDS: Kind[] = ["delivered", "transferred", "returned"];
export const STATUSES: Status[] = ["Active", "Expiring", "Expired", "Recalled"];
/** What a person must act on, the worst highest. Expired stock is not: it can no longer be sold or moved on. */
export const worry = (b: Batch) => (b.status === "Recalled" ? 2 : b.status === "Expiring" ? 1 : 0);
export const KIND_LABEL: Record<Kind, string> = { opening: "Already in stock", received: "Received", transferred: "Transferred", delivered: "Delivered", returned: "Returned", disposed: "Disposed" };
export const placeType = (p: Place) => p.type ?? PLACE_LABEL[p.kind];
export const PLACE_LABEL: Record<PlaceKind, string> = { principal: "Principal", branch: "Branch", outlet: "Outlet", disposal: "Disposal", warehouse: "Warehouse", unmapped: "Customer" };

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

// ---- the data, indexed once
export type Row = { m: Move; b: Batch; id: string };
export type Index = { data: TraceData; place: Map<string, Place>; batch: Map<string, Batch>; product: Map<string, string>; byDay: Map<string, Row[]>; first: string; last: string };
export const transit = (m: Move) => m.kind === "transferred" && !m.arrived && !m.unbooked;
const byDoc = new Intl.Collator("en", { numeric: true }).compare;
export function indexOf(data: TraceData): Index {
  const byDay = new Map<string, Row[]>();
  let first = data.lastDay;
  for (const r of data.batches.flatMap(lifeRows)) { (byDay.get(r.m.day) ?? byDay.set(r.m.day, []).get(r.m.day)!).push(r); if (r.m.day < first) first = r.m.day; }
  for (const rows of byDay.values()) rows.sort((a, c) => (a.m.time ?? "99").localeCompare(c.m.time ?? "99") || byDoc(a.m.doc, c.m.doc));
  return { data, place: new Map(data.places.map((p) => [p.id, p])), batch: new Map(data.batches.map((b) => [b.id, b])), product: new Map(data.products.map((p) => [p.id, p.name])), byDay, first, last: data.lastDay };
}
export const placeName = (x: Index, id: string) => x.place.get(id)?.name ?? id;
export const productName = (x: Index, b: Batch) => x.product.get(b.product) ?? b.product;
export const route = (x: Index, m: Move) => m.kind === "opening" ? placeName(x, m.to) : `${placeName(x, m.from)} → ${placeName(x, m.to)}`;
export const hubOf = (x: Index, id: string) => x.place.get(id)?.branch ?? id;
/** Only our own places and customers with a position can be shown or opened. */
export const onMap = (x: Index, id: string) => ["branch", "warehouse", "outlet"].includes(x.place.get(id)?.kind ?? "");
export const stockTotal = (b: Batch) => Object.values(onHand(b)).reduce((a, c) => a + c, 0);
/** Where a quantity is, the most first: stock is never shown without its warehouse or branch. */
export const byPlace = (x: Index, q: Record<string, number>) => Object.entries(q).filter(([, n]) => n).sort((a, c) => c[1] - a[1]).map(([id, n]) => `${placeName(x, id)} ${n.toLocaleString("en-US")}`).join(" · ");
/** What is on its way, by route. */
export const transitBy = (x: Index, b: Batch) => { const q: Record<string, number> = {}; for (const m of b.moves.filter(transit)) q[route(x, m)] = (q[route(x, m)] ?? 0) + m.qty; return q; };
export const transitTotal = (b: Batch) => b.moves.filter(transit).reduce((a, m) => a + m.qty, 0);
/** A batch's whole lifetime, from how it came in; lifeRows is the part between our own places. */
export const journey = (b: Batch): Row[] => b.moves.map((m, i) => ({ m, b, id: `${b.id}:${i}` })).filter((r) => r.m.kind !== "disposed");
export const lifeRows = (b: Batch): Row[] => journey(b).filter((r) => KINDS.includes(r.m.kind));
export const drawn = (x: Index, r: Row) => onMap(x, r.m.from) && onMap(x, r.m.to);
/** How often a batch moved. What a branch already had when the records begin is in its lifetime, but it is stock, not a movement. Without any it does not say that nothing moved: adjustments, for one, are not sent. */
export const moved = (b: Batch) => { const all = journey(b), at = new Set(all.map((r) => r.m.to)).size, n = all.filter((r) => r.m.kind !== "opening").length; return n ? `${n.toLocaleString("en-US")} movement${n === 1 ? "" : "s"}` : all.length ? `In stock at ${at} place${at === 1 ? "" : "s"} on ${dayFull(all[0].m.day)}` : "No movements"; };
/** The places a batch has to do with: where it moved, and where it has stock (received there and not moved since, or only on record). */
export const placesOf = (x: Index, b: Batch) => new Set([...journey(b).flatMap((r) => [r.m.from, r.m.to]), ...[onHand(b), b.recorded].flatMap((q) => Object.keys(q).filter((i) => q[i] > 0))].filter((i) => onMap(x, i)));
/** The places the map draws: only those a shown movement touches, as there are thousands of outlets; and the open batch's or place itself. */
export const shownPlaces = (x: Index, rows: Row[], b: Batch | null, plc: string | null) => new Set([...rows.flatMap((r) => [r.m.from, r.m.to]), ...(plc ? [plc] : []), ...(b ? placesOf(x, b) : [])].filter((i) => onMap(x, i)));

// ---- what is on the page
export type Filters = { day: string; hub: string | null; kinds: Set<Kind>; stat: Set<Status>; plc: string | null; bid: string | null };
export type Held = { b: Batch; at: string; qty: number }; // recalled, expiring or expired stock a branch has on hand now
export type Shown = { held: Held[]; dayAll: Row[]; base: Row[]; list: Row[]; counts: Record<Kind, number>; b: Batch | null };
export const touches = (r: Row, id: string) => r.m.from === id || r.m.to === id;
export function derive(x: Index, f: Filters): Shown {
  const dayAll = x.byDay.get(f.day) ?? [], inHub = (r: Row, h: string) => hubOf(x, r.m.from) === h || hubOf(x, r.m.to) === h;
  const base = dayAll.filter((r) => f.stat.has(r.b.status) && (!f.hub || inHub(r, f.hub)));
  const b = (f.bid && x.batch.get(f.bid)) || null;
  // a batch's life is listed newest first, like the day; the rail on the page reads it oldest first. A day lists what needs action first: recalled, then expiring
  const list = b ? lifeRows(b).reverse() : base.filter((r) => f.kinds.has(r.m.kind) && (!f.plc || touches(r, f.plc))).sort((a, c) => +(c.b.status === "Recalled") - +(a.b.status === "Recalled")); // recalled first, then the day as it went
  const counts = Object.fromEntries(KINDS.map((k) => [k, base.filter((r) => (!f.plc || touches(r, f.plc)) && r.m.kind === k).length])) as Record<Kind, number>;
  const held = (b ? [b] : x.data.batches.filter((c) => f.stat.has(c.status))).filter((c) => c.status !== "Active")
    .flatMap((c) => Object.entries(c.recorded).filter(([at, qty]) => qty > 0 && (b || !f.hub || at === f.hub)).map(([at, qty]) => ({ b: c, at, qty })))
    .sort((a, c) => worry(c.b) - worry(a.b) || (a.b.expiry ?? "").localeCompare(c.b.expiry ?? "")); // the soonest first
  return { held, dayAll, base, list, counts, b };
}
export const inHubCount = (x: Index, rows: Row[], h: string) => rows.filter((r) => hubOf(x, r.m.from) === h || hubOf(x, r.m.to) === h).length;

// ---- find: batches, places, documents
export type Hit = { t: "Batches" | "Places" | "Documents"; id: string; a: string; c: string; open: { bid?: string; plc?: string; mid?: string; day?: string } };
export function find(x: Index, query: string): Hit[] {
  const s = query.trim().toLowerCase(); if (!s) return [];
  const out: Hit[] = [];
  for (const b of x.data.batches) if ((productName(x, b) + " " + b.no).toLowerCase().includes(s)) out.push({ t: "Batches", id: b.id, a: productName(x, b), c: `${b.no} · ${b.status}`, open: { bid: b.id } });
  for (const p of x.data.places) if (onMap(x, p.id) && (p.name + " " + p.city).toLowerCase().includes(s)) out.push({ t: "Places", id: p.id, a: p.name, c: `${placeType(p)} · ${p.city}`, open: { plc: p.id } });
  let docs = 0; // newest first, and no further than the five that are shown
  if (s.length >= 3) for (const day of [...x.byDay.keys()].sort().reverse()) for (const { m, b, id } of docs < 5 ? x.byDay.get(day)! : []) if (m.doc.toLowerCase().includes(s)) { docs++; out.push({ t: "Documents", id, a: m.doc, c: `${dayFull(m.day)} · ${productName(x, b)}`, open: { bid: b.id, mid: id, day: m.day } }); }
  return (["Batches", "Places", "Documents"] as const).flatMap((t) => out.filter((h) => h.t === t).slice(0, 5)).slice(0, 12);
}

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
