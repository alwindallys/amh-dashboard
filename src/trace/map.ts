// The Trace map: the street map (streets.ts) over a plain ECharts drawing of the land, whose geo center and zoom are the camera. Places are HTML over the chart (so they stay keyboard reachable),
// movements are an SVG layer under the places; a comet runs along each (comet.ts). Imperative on purpose: it is driven by set(view), not by React renders.
import { GeoComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { building, reach } from "./buildings";
import { cometFrames, cometPic, cometRun, dashes, lead, leadFit, taper } from "./comet";
import { flight, type Camera } from "./flight";
import { block, shapesOf, spots } from "./group";
import { KIND_ICON, shapeOf, STATUS_ICON, svg, type Shape } from "./icons";
import { dayShort } from "../lib/days";
import { drawn, hubOf, KIND_LABEL, lanes, lifeTitle, ONE_END, onMap, placeName, placeType, shownPlaces, touches, transit, type Index, type Lane, type Row } from "./model";
import { COLOUR, MH, MW, Streets } from "./streets";
import type { DayView, Status } from "./types";

echarts.use([GeoComponent, CanvasRenderer]);

export type { Camera };
export type Layers = { flows: boolean; names: boolean; geo: boolean; soon: boolean };
export type MapView = {
  index: Index; rows: Row[]; warn: DayView["warn"]; batch: Row["b"] | null; own: string[]; hold: Map<string, number> | null; /* an open batch: its places, and what each has on hand */ plc: string | null;
  hov: string | null; sel: string | null; // a hovered row lights its route, else the selected one
  play: { i: number; n: number; to: string; ix: Map<string, number>; qty?: number; time?: string } | null; // a lifetime or day being played shows only what has already happened; qty, time: what a step of a day stands for
  lay: Layers; left: boolean; right: boolean; // which cards cover the map
};
export type MapHandlers = { openPlace(id: string): void; openBatch(bid: string, mid: string): void; roamed(): void; drawn(ids: Set<string>): void; zoomed(percent: number): void };

const MAXZ = 6000, NS = "http://www.w3.org/2000/svg";
const DROP = 64; // px between a place and its supplier's factory above it, or its write-off site below it: they stand beside the place, as nothing says where they are
const CITY = 7; // pixels per sheet unit from which a city fills the screen, so its places get their labels
const GEO: [string, number, number][] = [["Sumatra", 101.3, -0.2], ["Kalimantan", 114, 0.2], ["Sulawesi", 121.2, -2.3], ["Java", 110.2, -7.9], ["Papua", 137.5, -4.3]];
const xy = (p: { lat: number; lng: number }): [number, number] => [(p.lng - 91) / 52 * MW, (10.5 - p.lat) / 23.8 * MH];
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const f = (n: number) => n.toLocaleString("en-US");
const moving = (rows: Row[]) => rows.filter((r) => r.m.kind !== "writeoff"); // what counts as a movement, as in the lifetime's heading
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

type N = { el: HTMLElement; pin: HTMLElement; lab: HTMLElement; size?: [number, number]; html?: string; dw?: number | null };
type R = { g: SVGGElement; base: SVGPathElement; gr: SVGLinearGradientElement; hit: SVGPathElement; cm: SVGSVGElement; run?: Animation; pic: string; way: string; ph: number; tip: [string, string] };
const MANY: Record<Shape, string> = { Branch: "branches", Hospital: "hospitals", Clinic: "clinics", "Retail pharmacy": "retail pharmacies", Wholesaler: "wholesalers", Other: "other customers", Supplier: "suppliers", "Write-off site": "write-off sites" };
const overlap = (a: number[], b: number[]) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

export class TraceMap {
  private chart: echarts.ECharts;
  private view!: MapView;
  private cam: Camera | null = null;
  private nodes = new Map<string, N>();
  private rts = new Map<string, R>();
  private hp: string | null = null;
  private raf = 0;
  private rt: SVGSVGElement;
  private geo: HTMLElement[];
  private ro: ResizeObserver;
  private off: (() => void)[] = [];
  private lastPct = -1;
  private step = 0; // the step of a day whose line was last drawn
  private rid = 0;
  private legs: SVGGElement;
  private streets: Streets;

  constructor(private el: { chart: HTMLElement; ov: HTMLElement; tip: HTMLElement; stage: HTMLElement }, private land: string, private h: MapHandlers) {
    this.chart = echarts.init(el.chart);
    this.paint();
    this.geo = GEO.map(([n]) => { const e = document.createElement("div"); e.className = "t-geo"; e.textContent = n; el.ov.appendChild(e); return e; });
    el.ov.insertAdjacentHTML("afterbegin", '<svg class="t-rt" aria-hidden="true"></svg>');
    this.rt = el.ov.firstElementChild as SVGSVGElement;
    this.legs = document.createElementNS(NS, "g"); this.legs.setAttribute("class", "t-legs"); this.rt.appendChild(this.legs);
    this.streets = new Streets(this.rt);
    this.rt.addEventListener("click", (e) => { const t = (e.target as Element).closest<SVGElement>(".t-hit"); if (t) t.dataset.b ? h.openBatch(t.dataset.b, t.dataset.m!) : h.openPlace(t.dataset.p!); });
    this.rt.addEventListener("mousemove", (e) => {
      const t = (e.target as Element).closest(".t-hit"), r = t && [...this.rts.values()].find((v) => v.hit === t), s = el.stage.getBoundingClientRect();
      if (!r) { el.tip.hidden = true; return; }
      el.tip.innerHTML = `<b>${esc(r.tip[0])}</b><span>${esc(r.tip[1])}</span>`; el.tip.style.left = e.clientX - s.left + "px"; el.tip.style.top = e.clientY - s.top + "px"; el.tip.hidden = false;
    });
    this.rt.addEventListener("mouseleave", () => { el.tip.hidden = true; });
    el.ov.addEventListener("click", this.click);
    for (const ev of ["mouseover", "mouseout", "focusin", "focusout"]) el.ov.addEventListener(ev, this.pinTip);
    this.chart.on("georoam", () => { cancelAnimationFrame(this.raf); const g = (this.chart.getOption() as { geo: { center: [number, number]; zoom: number }[] }).geo[0]; this.cam = { center: g.center, zoom: g.zoom }; h.roamed(); this.render(); });
    this.ro = new ResizeObserver(() => { if (!el.chart.clientWidth) return; this.chart.resize(); if (this.view) { this.cam ??= this.home(true); this.render(); } });
    this.ro.observe(el.stage);
  }

  dispose() { cancelAnimationFrame(this.raf); this.streets.dispose(); this.ro.disconnect(); this.chart.dispose(); this.el.ov.replaceChildren(); this.nodes.clear(); this.rts.clear(); }

  // ---- the sheet, shown until the street map has loaded, so in its colours; dark mode keeps them too
  private paint() {
    const { water, land } = COLOUR, c = { sea: water, land, edge: land }, name = "trace", MWs = MW;
    // the sheet cuts neighbouring land with straight edges; stacked sea-coloured bands fade them out
    const fade = Array.from({ length: 16 }, (_, i) => { const w = 3 * (16 - i), o = ((i + 1) / 16).toFixed(3); return `<g fill="${c.sea}" fill-opacity="${o}" stroke="none"><rect x="0" y="0" width="${w}" height="${MH}"/><rect x="${MWs - w}" y="0" width="${w}" height="${MH}"/><rect x="0" y="0" width="${MWs}" height="${w}"/><rect x="0" y="${MH - w}" width="${MWs}" height="${w}"/></g>`; }).join("");
    echarts.registerMap(name, { svg: `<svg xmlns="${NS}" viewBox="0 0 ${MW} ${MH}"><path name="land" d="${this.land}"/>${fade}</svg>` });
    this.chart.setOption({
      animation: false, backgroundColor: c.sea,
      geo: { map: name, roam: true, scaleLimit: { min: 0.4, max: MAXZ }, center: this.cam?.center ?? [MW / 2, MH / 2], zoom: this.cam?.zoom ?? 1, itemStyle: { areaColor: c.land, borderColor: c.edge, borderWidth: 0.8 }, emphasis: { disabled: true }, select: { disabled: true }, tooltip: { show: false } },
      series: [],
    });
  }
  // ECharts stretches the map to fill its box, so give it a box with the sheet's own proportions
  private geoBox() { const W = this.chart.getWidth(), H = this.chart.getHeight(), s = Math.min((W - 48) / MW, (H - 80) / MH), w = MW * s, h = MH * s; return { left: (W - w) / 2, top: (H - h) / 2, width: w, height: h }; }
  private px = (p: number[]) => this.chart.convertToPixel({ geoIndex: 0 }, p) as number[];

  // ---- the camera
  fit(pts: [number, number][], minZ = 0.4, maxZ = 5, span = 12): Camera { // span: the least width and height shown, in sheet units
    const W = this.chart.getWidth(), H = this.chart.getHeight(), l = this.view?.left ? 372 : 0, r = this.view?.right ? 396 : 0, s0 = Math.min((W - 48) / MW, (H - 80) / MH);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const aw = Math.max(W - l - r - 200, 160), ah = Math.max(H - 124 - 140, 120), zoom = Math.min(maxZ, Math.max(minZ, Math.min(aw / (Math.max(x1 - x0, span) * s0), ah / (Math.max(y1 - y0, span) * s0))));
    const k = s0 * zoom, cx = l + (W - l - r) / 2, cy = 60 + (H - 124) / 2;
    return { center: [(x0 + x1) / 2 + (W / 2 - cx) / k, (y0 + y1) / 2 + (H / 2 - cy) / k], zoom };
  }
  /** An open batch that stays inside one city. */
  private get local() { const { batch: b, index: x, own } = this.view; return !!b && new Set(own.map((i) => x.place.get(i)!.city)).size === 1; }
  /** All that is shown. near: an open branch (or outlet) shows its own streets, leaving out what it moved with other cities. */
  home(near = false): Camera {
    const v = this.view, x = v.index, own = !!v.plc, all = [...shownPlaces(x, v.rows, v.own, v.plc)], ids = near && own ? all.filter((i) => hubOf(x, i) === hubOf(x, v.plc!)) : all;
    return this.fit(ids.length ? ids.map((i) => xy(x.place.get(i)!)) : [[0, 0], [MW, MH]], 0.4, own ? 180 : this.local && ids.length > 1 ? MAXZ : this.view.batch ? 60 : 5, own ? 3 : this.local && ids.length > 1 ? 0.3 : this.view.batch ? 2 : 12);
  }
  /** Returns how long it takes, in ms. */
  flyTo(c: Camera): number {
    cancelAnimationFrame(this.raf);
    if (reduced() || !this.cam) { this.cam = c; this.render(); return 0; }
    const way = flight(this.cam, c, this.chart.getWidth() * MW / this.geoBox().width); if (way.len < 0.01) { this.cam = c; this.render(); return 0; }
    const t0 = performance.now(), T = Math.min(1500, Math.max(560, way.len * 330));
    const step = (t: number) => {
      const u = Math.min(1, (t - t0) / T), e = u < 0.5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2;
      this.cam = way.at(e); this.render();
      if (u < 1) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step); return T;
  }
  /** Whether a movement has a line to see at this camera: its places stand apart, and clear of the cards. */
  private shows(r: Row, cam: Camera): boolean {
    const { index: x, own, rows, left, right } = this.view, W = this.chart.getWidth(), H = this.chart.getHeight(), k = this.geoBox().width / MW * cam.zoom, moves = (id: string) => rows.filter((r) => touches(r, id)).length;
    const items = [...shownPlaces(x, rows, own, null)].map((id) => { const p = x.place.get(id)!, [a, b] = xy(p); return { id, shape: shapeOf(p), x: W / 2 + (a - cam.center[0]) * k, y: H / 2 + (b - cam.center[1]) * k, n: moves(id) }; }).sort((a, c) => c.n - a.n);
    const [a, b] = [r.m.from, r.m.to].map((id) => items.find((i) => i.id === id)!), clear = (i: { x: number; y: number }) => i.x > (left ? 372 : 0) + 30 && i.x < W - (right ? 396 : 0) - 30 && i.y > 80 && i.y < H - 90;
    if (r.m.kind === "received") return clear(b) && b.y > 220; if (r.m.kind === "writeoff") return clear(a) && a.y < H - 220; // with room for the building beside it
    return clear(a) && clear(b) && Math.hypot(a.x - b.x, a.y - b.y) >= 300 && (this.local || !spots(items).some((g) => g.includes(a) && g.includes(b)));
  }
  /** A step of a replay: the whole batch or day where its line shows there, else close enough to see it; it stays put when the line already shows (a day does so first, as it has many steps in one city). Returns how long the move takes. */
  flyToStep(r: Row): number {
    if (!drawn(this.view.index, r)) return 0;
    if (!this.view.batch && this.cam && this.shows(r, this.cam)) return 0;
    const home = this.home(); if (this.shows(r, home)) return this.flyTo(home);
    return this.cam && this.shows(r, this.cam) ? 0 : this.flyToRow(r);
  }
  flyHome(near = false): number { return this.flyTo(this.home(near)); }
  /** As close as it takes for both ends to stand 460 px apart, or as far as the free part of the map allows, so they never group and the line between them shows. */
  flyToRow(x: Row): number {
    const ends = [x.m.from, x.m.to].filter((i) => onMap(this.view.index, i)).map((i) => xy(this.view.index.place.get(i)!)), [a, b] = ends; if (!a) return 0;
    if (!b) return this.flyTo(this.fit(ends, 0.4, 60, 0)); // only one end is on the map, such as where a receipt came in
    const d = Math.hypot(a[0] - b[0], a[1] - b[1]) * this.geoBox().width / MW;
    return this.flyTo(this.fit([a, b], 0.4, Math.min(MAXZ, Math.max(5, 460 / d)), 0));
  }
  zoomBy(k: number) { if (this.cam) this.flyTo({ center: this.cam.center, zoom: Math.min(MAXZ, Math.max(0.4, this.cam.zoom * k)) }); }

  set(view: MapView) { this.view = { ...view, rows: view.rows.filter((r) => drawn(view.index, r)).map((r) => { const at = r.m.kind === "received" ? r.m.to : r.m.from; return ONE_END.includes(r.m.kind) ? { ...r, m: { ...r.m, from: at, to: at } } : r; }) }; this.makers = new Map(view.rows.filter((r) => r.m.kind === "received").map((r) => [r.id, placeName(view.index, r.m.from)])); /* one end on the map, and the supplier by name */ if (!this.cam && this.chart.getWidth()) this.cam = this.home(true); this.render(); }

  // ---- events on the places
  private click = (e: Event) => {
    const t = (e.target as Element).closest<HTMLElement>("[data-place],[data-cl]"); if (!t || !this.cam) return;
    if (t.dataset.place) { this.h.openPlace(t.dataset.place); return; }
    // like the outlet coverage map: zoom just enough to fit every place in the cluster; places still touching stay grouped as smaller clusters
    const c = this.fit(t.dataset.cl!.split(",").map((i) => xy(this.view.index.place.get(i)!)), 0.4, MAXZ);
    this.flyTo({ center: c.center, zoom: Math.min(MAXZ, Math.max(c.zoom, this.cam.zoom * 1.7)) });
  };
  // hovering or focusing a place shows what it is and what it moved with
  private pinTip = (e: Event) => {
    const t = (e.target as Element).closest<HTMLElement>("[data-place],[data-cl]"), on = !!t && (e.type === "mouseover" || e.type === "focusin"), hp = on && t!.dataset.place ? t!.dataset.place! : null, tip = this.el.tip, x = this.view.index;
    if (hp !== this.hp) { this.hp = hp; this.render(); }
    if (!on) { tip.hidden = true; return; }
    const r = t!.getBoundingClientRect(), s = this.el.stage.getBoundingClientRect();
    if (t!.dataset.place) { const p = x.place.get(t!.dataset.place)!, n = moving(this.view.rows).filter((r) => touches(r, p.id)).length; tip.innerHTML = `<b>${esc(p.name)}</b><span>${placeType(p)} · ${esc(p.city)}</span>${n ? `<span>${n} movement${n === 1 ? "" : "s"}</span>` : ""}`; }
    else { const ids = t!.dataset.cl!.split(","), n = moving(this.view.rows).filter((r) => ids.some((i) => touches(r, i))).length; tip.innerHTML = `<b>${this.count(ids)}</b><span>${esc([...new Set(ids.map((i) => x.place.get(i)!.city))].slice(0, 3).join(", "))}</span>${n ? `<span>${n} movement${n === 1 ? "" : "s"}</span>` : ""}`; }
    tip.style.left = r.left - s.left + r.width / 2 + "px"; tip.style.top = r.top - s.top + "px"; tip.hidden = false;
  };

  private makers = new Map<string, string>(); // each receipt's supplier
  private curveBend = new Map<string, number>();
  private drawn = new Set<string>();
  private ctx = "";
  private curve(a: number[], b: number[], key: string) {
    const k = this.curveBend.get(key) ?? 0; this.curveBend.set(key, k + 1);
    const dx = b[0] - a[0], dy = b[1] - a[1], s = (k % 2 ? -1 : 1) * (0.1 + 0.08 * k), c = [(a[0] + b[0]) / 2 - dy * s, (a[1] + b[1]) / 2 + dx * s];
    return Array.from({ length: 29 }, (_, i): [number, number] => { const t = i / 28; return [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]]; });
  }
  /** End the line where it enters a box, so its end is not hidden under the markers. */
  private stop(pts: [number, number][], [x, y, w, h]: number[]): [number, number][] {
    const inside = (p: number[]) => p[0] > x && p[0] < x + w && p[1] > y && p[1] < y + h;
    let i = pts.length - 1; while (i > 0 && inside(pts[i])) i--;
    if (i === pts.length - 1) return pts;
    let a = pts[i], b = pts[i + 1];
    for (let n = 0; n < 8; n++) { const m: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (inside(m)) b = m; else a = m; }
    return [...pts.slice(0, i + 1), a];
  }
  private count(ids: string[]) { const s = [...new Set(ids.map((i) => shapeOf(this.view.index.place.get(i)!)))]; return `${ids.length} ${s.length === 1 ? MANY[s[0]] : "places"}`; }
  private node(key: string, make: () => string): N {
    let n = this.nodes.get(key);
    if (!n) { const el = document.createElement("div"); el.className = "t-nd"; el.innerHTML = make(); this.el.ov.appendChild(el); n = { el, pin: el.firstElementChild as HTMLElement, lab: el.lastElementChild as HTMLElement }; this.nodes.set(key, n); }
    return n;
  }

  private comet(q: R, run: boolean, pts: [number, number][] = [], len = 0, slow = false, w = 0, op = 0) {
    if (!run || reduced()) { q.run?.cancel(); q.run = undefined; q.way = ""; return; }
    const { k, D, ms } = cometRun(len, slow), pic = cometPic(w, op, k), way = pts.join(" ") + slow;
    if (pic !== q.pic) { q.pic = pic; q.cm.innerHTML = pic; }
    if (way === q.way) return;
    const p = q.run?.effect?.getComputedTiming().progress ?? q.ph; q.way = way; // the map moved: keep its place along the line
    q.run?.cancel(); q.run = q.cm.animate(cometFrames(pts, len, k, D), { duration: ms, iterations: Infinity }); q.run.currentTime = p * ms;
  }

  render() {
    const v = this.view, cam = this.cam; if (!v || !cam || !this.chart.getWidth()) return;
    const x = v.index, place = (id: string) => x.place.get(id)!, b = v.batch, play = v.play, pick = b && !play ? v.rows.find((r) => r.id === v.sel) : undefined, rows = pick ? [pick] : v.rows; // a picked movement stands alone, so nothing can group with its two places
    this.chart.setOption({ geo: { ...this.geoBox(), center: cam.center, zoom: cam.zoom } });
    const o = this.px([0, 0]), k = (this.px([100, 0])[0] - o[0]) / 100; // pixels per land unit
    this.streets.update(o, k, this.chart.getWidth(), this.chart.getHeight());
    const flows = lanes(rows, !!play && !!b), at = (r: Lane) => Math.min(...[...r.ids].map((i) => play!.ix.get(i)!)), hi = pick ?? rows.find((r) => r.id === (v.hov ?? v.sel)), foc = hi ? null : this.hp ?? v.plc, any = !!hi || !!foc, quiet = !b && !v.plc && k <= CITY, ends = hi ? [hi.m.from, hi.m.to] : foc ? [foc] : [];
    const rel = new Set(foc ? rows.filter((r) => touches(r, foc)).flatMap((r) => [r.m.from, r.m.to]) : []); // the place in focus and what it moved with
    // what moves: with a movement or place picked or hovered, only its own comets and warnings; otherwise all of them
    const scope = new Set(flows.filter((r) => (hi ? r.ids.has(hi.id) : !foc || touches(r, foc)))), hot = new Set((hi ? [hi] : foc ? rows.filter((r) => touches(r, foc)) : rows).filter((r) => r.b.status === "Recalled").flatMap((r) => [r.m.from, r.m.to]));
    // units in, out and on their way per place, as the server added them up; a picked movement stands alone, so there it is its own quantity
    const onWay = pick?.m.kind === "transferred" && !pick.m.arrived;
    const act: Record<string, { n: number; in: number; out: number; way: number; bad?: boolean }> = {}, { hold } = v, sum = (i: string) => (!pick ? place(i).sum : i === pick.m.from && pick.m.kind !== "received" ? { in: 0, out: pick.m.qty, way: 0 } : { in: onWay ? 0 : pick.m.got ?? pick.m.qty, out: 0, way: onWay ? pick.m.qty : 0 }) ?? { in: 0, out: 0, way: 0 };
    for (const r of rows) for (const i of new Set([r.m.from, r.m.to])) { const a = (act[i] ??= { n: 0, ...sum(i) }); if (r.m.kind !== "writeoff") a.n++; if (r.b.status === "Recalled") a.bad = true; }
    // recalled stock turns a building red. Stock expiring soon is at nearly every branch, so it is counted on the label instead; an open batch says it on its card
    const recalled = new Set(v.warn.filter((w) => w.status === "Recalled").map((w) => w.at)), soon = new Map(v.warn.filter((w) => v.lay.soon && w.status === "Expiring").map((w) => [w.at, w.n]));
    // places, grouped into clusters where they would overlap
    const prio = (a: { ring: number; act: number; n: number }) => a.ring * 1e6 + a.act * 1e3 + a.n;
    const shown = [...(pick ? new Set([pick.m.from, pick.m.to]) : shownPlaces(x, rows, v.own, v.plc))].map(place); this.streets.mark(shown.map((p) => p.city));
    const items = shown.map((p) => { const a = act[p.id], [px, py] = this.px(xy(p)); return { id: p.id, shape: shapeOf(p), x: px, y: py, act: a || recalled.has(p.id) || soon.has(p.id) ? 1 : 0, n: a?.n ?? 0, ring: ends.includes(p.id) ? 1 : 0 }; }).sort((a, c) => c.act - a.act || c.n - a.n); // not by what is hovered: that must never move a marker
    const deep = cam.zoom >= MAXZ * 0.98, web = deep || (!pick && this.local && cam.zoom >= this.home().zoom * 0.5), groups = spots(items, deep).map((m) => ({ m })); // web: places still touching get leader lines instead of a group, at the zoom limit and in a batch that stays inside one city
    // leader lines: each place's pin is pushed out along its own direction from the group's centre, tied by a line to a dot at its true spot
    // (places on exactly the same spot have no direction, so they spread evenly; the order depends only on position and id, so hovering never moves them)
    const legs: string[] = [], webbed = new Set<string>();
    for (const g of groups.filter((g) => web && g.m.length > 1)) {
      groups.splice(groups.indexOf(g), 1);
      const n = g.m.length, cx = g.m.reduce((t, m) => t + m.x, 0) / n, cy = g.m.reduce((t, m) => t + m.y, 0) / n, R = Math.max(56, n * 44 / (2 * Math.PI)), gap = 2 * Math.asin(Math.min(1, 44 / (2 * R)));
      const own = [...g.m].sort((a, c) => (a.id < c.id ? -1 : 1)).map((m, k) => ({ m, a: Math.hypot(m.x - cx, m.y - cy) > 2 ? Math.atan2(m.y - cy, m.x - cx) : -Math.PI / 2 + 2 * Math.PI * k / n })).sort((p, q) => p.a - q.a || (p.m.id < q.m.id ? -1 : 1));
      for (let i = 1; i < n; i++) own[i].a = Math.max(own[i].a, own[i - 1].a + gap);
      if (own[n - 1].a - own[0].a > 2 * Math.PI - gap) own.forEach((p, k) => (p.a = own[0].a + 2 * Math.PI * k / n)); // no room on this side: spread evenly instead
      for (const { m, a } of own) { const x = cx + R * Math.cos(a), y = cy + R * Math.sin(a); webbed.add(m.id); groups.push({ m: [{ ...m, x, y }] }); legs.push(`<line x1="${m.x.toFixed(1)}" y1="${m.y.toFixed(1)}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/><circle cx="${m.x.toFixed(1)}" cy="${m.y.toFixed(1)}" r="3"/>`); }
    }
    this.legs.innerHTML = legs.join("");
    const where = new Map<string, unknown>(); for (const g of groups) for (const m of g.m) where.set(m.id, g);
    const picked = new Set(hi ? ends : v.plc ? [v.plc] : []), stand = new Map<string, { at: number[]; tile: number[]; block: number[]; key: string }>(); // where each place's marker stands, the boxes of that marker and of its whole block, and which marker it is
    const used = new Set<string>(), boxes: number[][] = [], vis: { n: N; at: number[]; x: number; y: number; html: string; pr: number; i: number }[] = [];
    const say = (n: N, html: string, at: number[], x: number, y: number, pr: number, i: number) => {
      if (n.html !== html) { n.lab.innerHTML = html; n.html = html; n.size = undefined; }
      for (const [j, c] of [..."wud"].entries()) n.el.style.setProperty("--" + c, at[j] + 4 + "px");
      vis.push({ n, at, x, y, html, pr, i });
    };
    const badIn = (ms: typeof items) => ms.some((m) => act[m.id]?.bad || recalled.has(m.id)), warnings = (ms: typeof items): [Status, string][] => {
      const at = (ms2: typeof items) => (ms.length > 1 && ms2.length ? " in " + ms2.map((m) => place(m.id).name).join(", ") : ""); // of several places, say which holds the stock
      return [...(badIn(ms) ? [["Recalled", "Recalled batch" + at(ms.filter((m) => recalled.has(m.id)))] as [Status, string]] : []), ...ms.filter((m) => soon.has(m.id)).map((m) => [m, soon.get(m.id)!] as const).sort((a, c) => c[1] - a[1]).map(([m, n]) => ["Expiring", ms.length > 1 ? `${f(n)} expiring${at([m])}` : `${f(n)} batch${n === 1 ? "" : "es"} expiring`] as [Status, string])];
    }, warnHtml = (ws: [Status, string][]) => ws.map(([s, t]) => `<span class="st">${svg(STATUS_ICON[s], 12)}${t}</span>`).join("");
    const moves = (id: string) => !!act[id] && place(id).kind !== "outlet", count = (n: number) => `<span class="m">${f(n)} movement${n === 1 ? "" : "s"}</span>`;
    for (const g of groups) {
      // one marker per category; a picked place stands beside the others of its category
      const marks = shapesOf(g.m).flatMap((s) => { const ms = g.m.filter((m) => m.shape === s), own = ms.filter((m) => picked.has(m.id)), rest = ms.filter((m) => !picked.has(m.id)); return [...own.map((m) => [m]), ...(rest.length ? [rest] : [])]; });
      const lay = block(marks.map((ms) => ms[0].shape)), mixed = marks.length > 1, { x: gx, y: gy } = g.m[0], area = [gx - lay.box[0], gy - lay.box[1], 2 * lay.box[0], lay.box[1] + lay.box[2]]; boxes.push(area);
      marks.forEach((ms, mi) => {
        const lead = ms[0], single = ms.length === 1, ids = ms.map((m) => m.id), key = single ? lead.id : "c:" + ids.join(), isAct = ms.some((m) => m.act), ring = ms.some((m) => m.ring), dim = any && !ring && !ms.some((m) => rel.has(m.id)), lp = place(lead.id), px = gx + lay.at[mi][0], py = gy + lay.at[mi][1];
        const [tw, tu, td] = reach(lead.shape).map((v) => v * lay.k); for (const i of ids) stand.set(i, { at: [px, py], tile: [px - tw, py - tu, 2 * tw, tu + td], block: area, key });
        const n = this.node(key, () => `<button type="button" class="t-pin" style="${reach(lead.shape).map((v, i) => `--b${"wud"[i]}:${v}px`).join(";")}" ${single ? `data-place="${lead.id}"` : `data-cl="${ids.join()}"`}>${building(lead.shape)}<span class="t-bdg">!</span>${single ? "" : `<span class="t-cnt">${ids.length}</span>`}</button><div class="t-lab off r"></div>`);
        used.add(key); n.el.hidden = false; n.el.style.transform = `translate(${px}px,${py}px)`;
        const { pin } = n, bad = badIn(ms), ws = warnings(ms);
        pin.setAttribute("aria-label", (single ? lp.name : this.count(ids)) + ws.map(([, t]) => `, ${t.toLowerCase()}`).join(""));
        pin.classList.toggle("in", mixed); pin.classList.toggle("idle", !isAct && !ring); pin.classList.toggle("sel", ring); pin.classList.toggle("warn", bad); n.el.classList.toggle("dim", dim);
        const h = ms.some((m) => hot.has(m.id)); if (h && !pin.classList.contains("hot")) pin.style.setProperty("--at", -(performance.now() % 2400) + "ms"); pin.classList.toggle("hot", h); // every warning ripples in step, whenever it started
        pin.querySelector<HTMLElement>(".t-bdg")!.hidden = !bad || !!b;
        const dw = !!play && ids.includes(play.to);
        if (dw && n.dw !== play!.n) { pin.classList.remove("dwell"); void pin.offsetWidth; pin.classList.add("dwell"); n.dw = play!.n; } else if (!dw && n.dw != null) { pin.classList.remove("dwell"); n.dw = null; }
        const a = act[lead.id], named = single && (picked.has(lead.id) || (!mixed && (ring || webbed.has(lead.id) || (isAct && (!quiet || !!ws.length || moves(lead.id)))))); // in the country view only our own places and warnings get a label; the rest show theirs on hover
        const html = !named ? "" : `<b>${esc(lp.name)}</b>` + (hold?.has(lead.id) ? `<span class="q">${f(hold.get(lead.id)!)}</span>` : "") + warnHtml(ws)
          + (quiet && a ? count(a.n) : a ? `<span class="m">${a.in ? `<span>${svg("in", 12)}${f(a.in)}</span>` : ""}${a.out ? `<span>${svg("out", 12)}${f(a.out)}</span>` : ""}${a.way ? `<span>${svg("swap", 12)}${f(a.way)}</span>` : ""}</span>` : "");
        say(n, html, reach(lead.shape).map((v, i) => v * lay.k * (i ? 1 : 1.35)), px, py, prio(lead), boxes.length - 1); // beside its ring on the ground (--d in trace.css), which reaches wider than the building
      });
      if (g.m.length === 1) continue;
      // one label for all of a spot, unless a picked place there has its own
      const ids = g.m.map((m) => m.id), key = "s:" + ids.join(), ws = warnings(g.m), n = this.node(key, () => `<span hidden></span><div class="t-lab off r"></div>`), cities = [...new Set(ids.map((i) => place(i).city))];
      used.add(key); n.el.style.transform = `translate(${gx}px,${gy}px)`; n.el.classList.toggle("dim", any && !g.m.some((m) => m.ring || rel.has(m.id)));
      const mvN = moving(rows).filter((r) => ids.some((i) => touches(r, i))).length, named = !ids.some((i) => picked.has(i)) && g.m.some((m) => m.act) && (!quiet || !!ws.length || ids.some(moves)), hubs = quiet ? ids.filter((i) => place(i).kind !== "outlet") : []; // from afar a spot goes by our own place there
      say(n, named ? `<b>${hubs.length === 1 ? esc(place(hubs[0]).name) : this.count(ids) + (cities.length === 1 ? " in " + esc(cities[0]) : "")}</b>${warnHtml(ws)}${mvN ? count(mvN) : ""}` : "", lay.box, gx, gy, prio(g.m[0]), boxes.length - 1);
    }
    // the supplier's factory above a place it sent to, the write-off site below one that wrote off; a replay adds them as it gets there
    const sides = new Map<string, { e: { at: number[]; tile: number[] }; up: boolean; ls: Lane[] }>();
    if (v.lay.flows || pick) for (const r of flows) { const e = stand.get(r.m.from); if (!e || !ONE_END.includes(r.m.kind) || (play && at(r) > play.i)) continue; const k = r.m.kind + ":" + e.key, s = sides.get(k) ?? { e, up: r.m.kind === "received", ls: [] }; s.ls.push(r); sides.set(k, s); }
    for (const [key, { e, up, ls }] of sides) {
      const shape: Shape = up ? "Supplier" : "Write-off site", [w, u, d] = reach(shape), px = e.at[0], py = up ? e.tile[1] - 8 - DROP - d : e.tile[1] + e.tile[3] + 8 + DROP + u, name = up ? [...new Set(ls.flatMap((r) => [...r.ids].map((i) => this.makers.get(i)!)))].join(", ") : "Written off";
      const n = this.node(key, () => `<div role="img" class="t-pin t-side" style="--bw:${w}px;--bu:${u}px;--bd:${d}px">${building(shape)}</div><div class="t-lab off r"></div>`); used.add(key); n.el.hidden = false; n.el.style.transform = `translate(${px}px,${py}px)`; n.el.classList.toggle("dim", any && !(hi ? ls.some((r) => r.ids.has(hi.id)) : ls.some((r) => touches(r, foc!))));
      n.pin.title = up ? `${name}. Supplier, its address is not in Accurate` : "Written off. The place is not in Accurate"; n.pin.setAttribute("aria-label", n.pin.title);
      boxes.push([px - w, py - u, 2 * w, u + d]); say(n, `<b>${esc(name)}</b>${up ? "" : `<span class="m">${f(ls.reduce((t, r) => t + r.m.qty, 0))}</span>`}`, [w, u, d], px, py, 1, boxes.length - 1);
    }
    for (const [key, n] of this.nodes) { if (/^[cs]:/.test(key) && !used.has(key)) { n.el.remove(); this.nodes.delete(key); } else if (!used.has(key)) { n.el.hidden = true; } }
    // where every line runs, also those a replay has yet to draw, so labels keep off them and never move during it
    const SW = this.chart.getWidth(), SH = this.chart.getHeight(), away = (p: number[][]) => p.every((q) => q[0] < -100) || p.every((q) => q[0] > SW + 100) || p.every((q) => q[1] < -100) || p.every((q) => q[1] > SH + 100); // wholly off the screen: a day close up has most of its places and lines there
    this.curveBend.clear(); const ways = new Map<string, { same: boolean; ends2: { at: number[]; tile: number[]; block: number[]; key: string }[]; pts: [number, number][] }>();
    if (v.lay.flows || pick) for (const r of flows) {
      if (ONE_END.includes(r.m.kind)) {
        const e = stand.get(r.m.to)!, [px] = e.at, y0 = r.m.kind === "received" ? e.tile[1] - 4 - DROP : e.tile[1] + e.tile[3] + 4, pts = Array.from({ length: 29 }, (_, i): [number, number] => [px, y0 + DROP * i / 28]);
        if (!away(pts)) ways.set(r.id, { same: false, ends2: [e, e], pts }); continue;
      }
      const [sa, sc] = [r.m.from, r.m.to].map((i) => this.px(xy(place(i)))), near = Math.hypot(sa[0] - sc[0], sa[1] - sc[1]) < 40; // spots too close for a line between them: it runs between their pushed out markers
      const same = where.get(r.m.from) === where.get(r.m.to), ends2 = [r.m.from, r.m.to].map((i) => { if (!webbed.has(i) || near) return stand.get(i)!; const [px, py] = this.px(xy(place(i))), dot = [px - 3, py - 3, 6, 6]; return { at: [px, py], tile: dot, block: dot, key: i }; }), [pa, pc] = ends2.map((e) => e.at); // to the marker itself, which may stand beside its spot
      if (same && !(ends.includes(r.m.from) && ends.includes(r.m.to))) continue; if (Math.hypot(pa[0] - pc[0], pa[1] - pc[1]) < 22) continue;
      const pts = this.curve(pa, pc, [r.m.from, r.m.to].sort().join()); if (!away(pts)) ways.set(r.id, { same, ends2, pts });
    }
    const crossed = ([x, y, w, h]: number[]) => [...ways.values()].filter(({ pts }) => pts.some((p, i) => i && [0, 0.25, 0.5, 0.75].some((t) => { const q = pts[i - 1], a = q[0] + (p[0] - q[0]) * t, b = q[1] + (p[1] - q[1]) * t; return a > x && a < x + w && b > y && b < y + h; }))).length;
    // labels: the free side that covers the fewest lines, highest priority first
    const H = this.chart.getHeight(), x0 = v.left ? 372 : 0, x1 = this.chart.getWidth() - (v.right ? 396 : 0), taken = [...boxes]; // clear of the open cards, as in fit()
    for (const q of vis.sort((a, c) => c.pr - a.pr)) {
      if (!q.html || !v.lay.names || away([[q.x, q.y]])) { q.n.lab.classList.add("off"); continue; }
      q.n.size ??= [q.n.lab.offsetWidth, q.n.lab.offsetHeight]; const [w, h] = q.n.size, [aw, au, ad] = q.at.map((v) => v + 4);
      const sides: Record<string, number[]> = { r: [q.x + aw, q.y - h / 2, w, h], l: [q.x - aw - w, q.y - h / 2, w, h], t: [q.x - w / 2, q.y - au - h, w, h], b: [q.x - w / 2, q.y + ad, w, h] };
      const s = Object.keys(sides).filter((s) => { const r = sides[s]; return r[0] > x0 + 4 && r[1] > 56 && r[0] + w < x1 - 4 && r[1] + h < H - 4 && !taken.some((t, j) => j !== q.i && overlap(r, t)) && ![...stand.values()].some((t) => t.block === boxes[q.i] && (t.at[0] !== q.x || t.at[1] !== q.y) && overlap(r, t.tile)); }).map((s) => [s, crossed(sides[s])] as const).sort((a, b) => a[1] - b[1])[0]?.[0];
      if (s) { q.n.lab.className = "t-lab " + s; taken.push(sides[s]); } else q.n.lab.className = "t-lab off r";
    }
    // movement routes
    const ctx = [b?.id, !!play, pick?.id].join(); // what is drawn slowly again: a batch, a replay, a picked movement
    if (ctx !== this.ctx) { this.ctx = ctx; this.drawn.clear(); const q = pick && this.rts.get(pick.id); if (q) { this.comet(q, false); q.g.remove(); q.cm.remove(); this.rts.delete(pick.id); } }
    if (play && !b && play.n !== this.step) { this.step = play.n; const l = flows.find((r) => r.ids.has(v.sel!)), q = l && this.rts.get(l.id); if (l) this.drawn.delete(l.id); if (q) { this.comet(q, false); q.g.remove(); q.cm.remove(); this.rts.delete(l.id); } } // goods going the same way again draw their line again
    const tags: string[] = [], qmax = Math.max(1, ...flows.map((r) => r.m.qty)), seen = new Set<string>();
    if (v.lay.flows || pick) for (const r of flows) {
      if (play && at(r) > play.i) continue; // not yet played
      const way = ways.get(r.id); if (!way) continue; const { same, ends2, pts } = way, [pa, pc] = ends2.map((e) => e.at);
      const on = !!hi && r.ids.has(hi.id), tr2 = transit(r.m), w = (2 + 1.4 * r.m.qty / qmax) * (on ? 1.3 : 1), op = any && !on ? (foc && touches(r, foc) ? 1 : 0.4) : 1; // in full colour, and readable even when another leads
      const between = (k: "tile" | "block") => { const [from, to] = ends2.map((e) => [e[k][0] - 5, e[k][1] - 5, e[k][2] + 10, e[k][3] + 10]); return this.stop(this.stop(pts, to).reverse(), from).reverse(); }, long = (p: [number, number][]) => p.reduce((t, q, i) => t + (i ? Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);
      let sp = ONE_END.includes(r.m.kind) ? pts : between(same ? "tile" : "block"); if (long(sp) < 20) sp = between("tile"); // both ends stop short of the markers; blocks standing close leave no room, so there the line runs to the marker itself
      const z = sp[sp.length - 1], d = "M" + sp.map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join("L");
      if (on) { // beside the line, on the side it bends to, so the light is never hidden; elsewhere where a marker, a label or the line itself is in the way
        const [mx, my] = pts[14], [nx, ny] = ONE_END.includes(r.m.kind) ? [1, 0] : [mx - (pa[0] + pc[0]) / 2, my - (pa[1] + pc[1]) / 2], n = Math.hypot(nx, ny) || 1, free = [ONE_END.includes(r.m.kind) ? 1.4 : 1, 1.6].flatMap((far) => [14, 19, 9].flatMap((i) => [1, -1].map((d) => [pts[i][0] + d * far * nx / n * 56, pts[i][1] + d * far * ny / n * 22]))), [tx, ty] = free.find(([a, b]) => ![...taken, ...sp.map(([x, y]) => [x - 4, y - 4, 8, 8])].some((t) => overlap([a - 46, b - 13, 92, 26], t))) ?? free[0]; tags.push(`<div class="t-ftag${tr2 ? " t-dash" : ""}" style="left:${tx}px;top:${ty}px">${svg(KIND_ICON[r.m.kind], 12)}${f(play?.qty ?? hi!.m.qty)}${b ? " · " + dayShort(hi!.m.day) : play?.time ? " · " + play.time : ""}</div>`); }
      if (long(sp) < (pick || (play && r.ids.has(v.sel!)) ? 8 : 60)) continue; // markers this close leave a scrap that looks like a stray mark; it shows once zoomed in. The movement being looked at always shows
      seen.add(r.id);
      let q = this.rts.get(r.id);
      if (!q) {
        const g = document.createElementNS(NS, "g"); g.dataset.k = r.m.kind; g.innerHTML = `<path class="t-base"/><linearGradient id="trg${++this.rid}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="currentColor" stop-opacity=".35"/><stop offset="1" stop-color="currentColor"/></linearGradient><g class="t-lead"></g><path class="t-hit"/>`; this.rt.appendChild(g);
        // the first time a line shows it is drawn slowly, at the pace the eye follows; one that only comes back as the map zooms just fades in
        const draw = Math.min(2600, Math.max(1400, long(sp) * 6)); if (!this.drawn.has(r.id) && !(play && at(r) < play.i && !r.ids.has(v.sel!))) { this.drawn.add(r.id); g.setAttribute("class", "new"); g.children[2].innerHTML = lead; g.children[2].insertAdjacentHTML("afterend", `<mask id="tmk${this.rid}" maskUnits="userSpaceOnUse" x="-9999" y="-9999" width="19998" height="19998"><path class="t-pen" pathLength="1"/></mask>`); g.children[0].setAttribute("mask", `url(#tmk${this.rid})`); /* the pen uncovers the tapered line */ g.style.setProperty("--draw", draw + "ms"); if (play) this.nodes.get(stand.get(play.to)?.key ?? "")?.pin.style.setProperty("--step", draw + "ms"); /* the ring fills as the line arrives */ } else g.setAttribute("class", "back");
        g.addEventListener("animationend", (e) => { if (e.animationName === "t-draw") { g.classList.remove("new"); g.children[0].removeAttribute("mask"); g.querySelector("mask")?.remove(); setTimeout(() => g.children[2].replaceChildren(), 400); this.render(); this.h.drawn(r.ids); } }); // drawn: now its comet may start
        q = { g, base: g.children[0] as SVGPathElement, gr: g.children[1] as SVGLinearGradientElement, hit: g.lastElementChild as SVGPathElement, cm: document.createElementNS(NS, "svg"), pic: "", way: "", ph: g.classList.contains("new") ? 0 : Math.random(), tip: ["", ""] }; this.rts.set(r.id, q); q.cm.setAttribute("class", "t-cm"); q.cm.dataset.k = r.m.kind; this.rt.after(q.cm);
      }
      q.g.classList.remove("out"); q.hit.dataset.b = b || r.ids.size === 1 ? r.b.id : ""; q.hit.dataset.m = r.id; q.hit.dataset.p = r.m.to; /* a line of several batches opens the place they went to */ q.tip = [lifeTitle(x, r.m), `${KIND_LABEL[r.m.kind]} · ${f(r.m.qty)}${r.ids.size > 1 ? ` · ${r.ids.size} movements` : b ? " · " + dayShort(r.m.day) : ""}${tr2 ? " · in transit" : ""}`];
      q.base.setAttribute("d", tr2 ? dashes(sp, w, [this.chart.getWidth(), H]) : taper(sp, w)); leadFit(q.g.children[2], w, long(sp)); q.g.querySelectorAll("path:not(.t-base)").forEach((p) => p.setAttribute("d", d));
      ["x1", "y1", "x2", "y2"].forEach((n, i) => q.gr.setAttribute(n, String([...sp[0], ...z][i]))); q.base.setAttribute("fill", `url(#${q.gr.id})`); // the line widens and strengthens toward its end, so direction reads without arrowheads or movement
      q.g.style.opacity = String(op);
      const run = scope.has(r) && !q.g.classList.contains("new"); // a line being drawn has no comet, its own tip leads the eye
      this.comet(q, run, sp, long(sp), tr2, w, op);
      q.hit.setAttribute("stroke-width", "14");
    }
    for (const [key, q] of this.rts) if (!seen.has(key) && !q.g.classList.contains("out")) { q.g.classList.add("out"); this.comet(q, false); setTimeout(() => { if (q.g.classList.contains("out")) { q.g.remove(); q.cm.remove(); this.rts.delete(key); } }, 220); }
    this.el.ov.querySelectorAll(".t-ftag").forEach((t) => t.remove()); this.el.ov.insertAdjacentHTML("beforeend", tags.join(""));
    GEO.forEach(([, lng, lat], i) => { const [gx, gy] = this.px(xy({ lng, lat })); this.geo[i].style.left = gx + "px"; this.geo[i].style.top = gy + "px"; this.geo[i].hidden = !v.lay.geo || k > CITY || boxes.some((b) => overlap(b, [gx - 30, gy - 8, 60, 16])); });
    const pct = Math.round(cam.zoom * 100); if (pct !== this.lastPct) { this.lastPct = pct; this.h.zoomed(pct); }
  }
}
