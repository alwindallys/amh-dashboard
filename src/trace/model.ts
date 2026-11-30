// What the Trace screen shows, as plain functions over TraceData: the day's movements, or one batch's whole life. No React, no DOM.
import { onHand, type Batch, type Kind, type Move, type Place, type PlaceKind, type Status, type TraceData } from "../library/port/traceabilitySample";

export { onHand };
export const KINDS: Kind[] = ["received", "transferred", "delivered", "returned", "disposed"];
export const STATUSES: Status[] = ["Active", "Expired", "Recalled"];
export const KIND_LABEL: Record<Kind, string> = { received: "Received", transferred: "Transferred", delivered: "Delivered", returned: "Returned", disposed: "Disposed" };
export const PLACE_LABEL: Record<PlaceKind, string> = { principal: "Principal", branch: "Branch", outlet: "Outlet", disposal: "Disposal" };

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
export const transit = (m: Move) => m.kind === "transferred" && !m.arrived;
export function indexOf(data: TraceData): Index {
  const byDay = new Map<string, Row[]>(), docNo = (r: Row) => +r.m.doc.slice(3);
  let first = data.lastDay;
  for (const b of data.batches) b.moves.forEach((m, i) => { (byDay.get(m.day) ?? byDay.set(m.day, []).get(m.day)!).push({ m, b, id: `${b.id}:${i}` }); if (m.day < first) first = m.day; });
  for (const rows of byDay.values()) rows.sort((a, c) => docNo(a) - docNo(c));
  return { data, place: new Map(data.places.map((p) => [p.id, p])), batch: new Map(data.batches.map((b) => [b.id, b])), product: new Map(data.products.map((p) => [p.id, p.name])), byDay, first, last: data.lastDay };
}
export const placeName = (x: Index, id: string) => x.place.get(id)?.name ?? id;
export const productName = (x: Index, b: Batch) => x.product.get(b.product) ?? b.product;
export const route = (x: Index, m: Move) => `${placeName(x, m.from)} → ${placeName(x, m.to)}`;
export const hubOf = (x: Index, id: string) => x.place.get(id)?.branch ?? id;
export const stockTotal = (b: Batch) => Object.values(onHand(b)).reduce((a, c) => a + c, 0);
export const transitTotal = (b: Batch) => b.moves.filter(transit).reduce((a, m) => a + m.qty, 0);
export const lifeRows = (b: Batch): Row[] => b.moves.map((m, i) => ({ m, b, id: `${b.id}:${i}` }));

// ---- what is on the page
export type Filters = { day: string; hub: string | null; kinds: Set<Kind>; stat: Set<Status>; plc: string | null; bid: string | null };
export type Shown = { dayAll: Row[]; base: Row[]; list: Row[]; counts: Record<Kind, number>; b: Batch | null };
export const touches = (r: Row, id: string) => r.m.from === id || r.m.to === id;
export function derive(x: Index, f: Filters): Shown {
  const dayAll = x.byDay.get(f.day) ?? [], inHub = (r: Row, h: string) => hubOf(x, r.m.from) === h || hubOf(x, r.m.to) === h;
  const base = dayAll.filter((r) => f.stat.has(r.b.status) && (!f.hub || inHub(r, f.hub)));
  const b = (f.bid && x.batch.get(f.bid)) || null;
  // a batch's life is listed newest first, like the day; the rail on the page reads it oldest first
  const list = b ? lifeRows(b).reverse() : base.filter((r) => f.kinds.has(r.m.kind) && (!f.plc || touches(r, f.plc)));
  const counts = Object.fromEntries(KINDS.map((k) => [k, base.filter((r) => (!f.plc || touches(r, f.plc)) && r.m.kind === k).length])) as Record<Kind, number>;
  return { dayAll, base, list, counts, b };
}
export const inHubCount = (x: Index, rows: Row[], h: string) => rows.filter((r) => hubOf(x, r.m.from) === h || hubOf(x, r.m.to) === h).length;

// ---- find: batches, places, documents
export type Hit = { t: "Batches" | "Places" | "Documents"; id: string; a: string; c: string; open: { bid?: string; plc?: string; mid?: string; day?: string } };
export function find(x: Index, query: string): Hit[] {
  const s = query.trim().toLowerCase(); if (!s) return [];
  const out: Hit[] = [];
  for (const b of x.data.batches) if ((productName(x, b) + " " + b.no).toLowerCase().includes(s)) out.push({ t: "Batches", id: b.id, a: productName(x, b), c: `${b.no} · ${b.status}`, open: { bid: b.id } });
  for (const p of x.data.places) if ((p.name + " " + p.city).toLowerCase().includes(s)) out.push({ t: "Places", id: p.id, a: p.name, c: `${PLACE_LABEL[p.kind]} · ${p.city}`, open: { plc: p.id } });
  if (s.length >= 3) for (const b of x.data.batches) b.moves.forEach((m, i) => { if (m.doc.toLowerCase().includes(s)) out.push({ t: "Documents", id: `${b.id}:${i}`, a: m.doc, c: `${dayFull(m.day)} · ${productName(x, b)}`, open: { bid: b.id, mid: `${b.id}:${i}`, day: m.day } }); });
  return (["Batches", "Places", "Documents"] as const).flatMap((t) => out.filter((h) => h.t === t).slice(0, 5)).slice(0, 12);
}
