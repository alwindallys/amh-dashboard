// The Trace map: the street map (streets.ts) over a plain ECharts drawing of the land, whose geo center and zoom are the camera. Places are HTML over the chart (so they stay keyboard reachable),
// movements are an SVG layer under the places; the illustrated look adds a comet running along each (comet.ts). Imperative on purpose: it is driven by set(view), not by React renders.
import { GeoComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { onHand, type Status } from "../library/port/traceabilitySample";
import { cometFrames, cometPic, cometRun } from "./comet";
import { block, shapesOf, spots } from "./group";
import { KIND_ICON, marker, reach, shapeOf, STATUS_ICON, svg, type Look, type Shape } from "./icons";
import { dayShort, hubOf, KIND_LABEL, onMap, placeName, placeType, route, touches, transit, type Held, type Index, type Row } from "./model";
import { COLOURS, MH, MW, Streets } from "./streets";

echarts.use([GeoComponent, CanvasRenderer]);

export type Camera = { center: [number, number]; zoom: number };
export type Layers = { flows: boolean; names: boolean; geo: boolean };
export type MapView = {
  index: Index; rows: Row[]; held: Held[]; batch: Row["b"] | null; plc: string | null;
  hov: string | null; sel: string | null; // a hovered row lights its route, else the selected one
  play: { i: number; n: number; step: number; to: string; ix: Map<string, number> } | null; // a lifetime being played shows only what has already happened
  lay: Layers; look: Look; left: boolean; right: boolean; // which cards cover the map
};
export type MapHandlers = { openPlace(id: string): void; openBatch(bid: string, mid: string): void; roamed(): void; zoomed(percent: number): void };

const MAXZ = 200, NS = "http://www.w3.org/2000/svg";
const CITY = 7; // pixels per sheet unit from which a city fills the screen, so its places get their labels
const GEO: [string, number, number][] = [["Sumatra", 101.3, -0.2], ["Kalimantan", 114, 0.2], ["Sulawesi", 121.2, -2.3], ["Java", 110.2, -7.9], ["Papua", 137.5, -4.3]];
const xy = (p: { lat: number; lng: number }): [number, number] => [(p.lng - 91) / 52 * MW, (10.5 - p.lat) / 23.8 * MH];
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const f = (n: number) => n.toLocaleString("en-US");
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

type N = { el: HTMLElement; pin: HTMLElement; lab: HTMLElement; size?: [number, number]; html?: string; dw?: number | null };
type R = { g: SVGGElement; base: SVGPathElement; tipEnd: SVGPathElement; hit: SVGPathElement; cm: SVGSVGElement; run?: Animation; pic: string; way: string; ph: number; tip: [string, string] };
const MANY: Record<Shape, string> = { Branch: "branches", Hospital: "hospitals", Clinic: "clinics", "Retail pharmacy": "retail pharmacies", Wholesaler: "wholesalers" };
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
  private legs: SVGGElement;
  private streets: Streets;

  constructor(private el: { chart: HTMLElement; ov: HTMLElement; tip: HTMLElement; stage: HTMLElement }, private land: string, private h: MapHandlers, private look: Look) {
    this.chart = echarts.init(el.chart);
    this.paint();
    this.geo = GEO.map(([n]) => { const e = document.createElement("div"); e.className = "t-geo"; e.textContent = n; el.ov.appendChild(e); return e; });
    el.ov.insertAdjacentHTML("afterbegin", '<svg class="t-rt" aria-hidden="true"></svg>');
    this.rt = el.ov.firstElementChild as SVGSVGElement;
    this.legs = document.createElementNS(NS, "g"); this.legs.setAttribute("class", "t-legs"); this.rt.appendChild(this.legs);
    this.streets = new Streets(this.rt, look);
    this.rt.addEventListener("click", (e) => { const t = (e.target as Element).closest<SVGElement>(".t-hit"); if (t) h.openBatch(t.dataset.b!, t.dataset.m!); });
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
    const { water, land } = COLOURS[this.look], c = { sea: water, land, edge: land }, name = "trace-" + this.look, MWs = MW;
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
  fitPlaces(ids: string[]) { return this.fit(ids.map((i) => xy(this.view.index.place.get(i)!))); }
  /** All that is shown. near: an open branch (or outlet) shows its own streets, leaving out what it moved with other cities. */
  home(near = false): Camera {
    const v = this.view, x = v.index, own = !!v.plc, all = [...new Set([...v.rows.flatMap((x) => [x.m.from, x.m.to]), ...(v.plc ? [v.plc] : [])])], ids = near && own ? all.filter((i) => hubOf(x, i) === hubOf(x, v.plc!)) : all;
    return this.fit(ids.length ? ids.map((i) => xy(x.place.get(i)!)) : [[0, 0], [MW, MH]], 0.4, own ? MAXZ * 0.9 : 5, own ? 3 : 12);
  }
  flyTo(c: Camera) {
    cancelAnimationFrame(this.raf);
    if (reduced() || !this.cam) { this.cam = c; this.render(); return; }
    const a = this.cam, t0 = performance.now(), T = 560;
    const step = (t: number) => {
      const u = Math.min(1, (t - t0) / T), e = u < 0.5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2;
      this.cam = { center: [a.center[0] + (c.center[0] - a.center[0]) * e, a.center[1] + (c.center[1] - a.center[1]) * e], zoom: a.zoom * (c.zoom / a.zoom) ** e }; this.render();
      if (u < 1) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  flyHome(near = false) { this.flyTo(this.home(near)); }
  flyToRow(x: Row) { this.flyTo(this.fitPlaces([x.m.from, x.m.to])); }
  zoomBy(k: number) { if (this.cam) this.flyTo({ center: this.cam.center, zoom: Math.min(MAXZ, Math.max(0.4, this.cam.zoom * k)) }); }

  /** Another look draws its markers and map anew, with the camera left where it is. */
  set(view: MapView) { this.view = view; if (view.look !== this.look) { this.look = view.look; for (const n of this.nodes.values()) n.el.remove(); this.nodes.clear(); this.streets.dispose(); this.streets = new Streets(this.rt, view.look); this.paint(); } if (!this.cam && this.chart.getWidth()) this.cam = this.home(true); this.render(); }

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
    if (t!.dataset.place) { const p = x.place.get(t!.dataset.place)!, n = this.view.rows.filter((r) => touches(r, p.id)).length; tip.innerHTML = `<b>${esc(p.name)}</b><span>${placeType(p)} · ${esc(p.city)}</span>${n ? `<span>${n} movement${n === 1 ? "" : "s"}</span>` : ""}`; }
    else { const ids = t!.dataset.cl!.split(","), n = this.view.rows.filter((r) => ids.some((i) => touches(r, i))).length; tip.innerHTML = `<b>${this.count(ids)}</b><span>${esc([...new Set(ids.map((i) => x.place.get(i)!.city))].slice(0, 3).join(", "))}</span>${n ? `<span>${n} movement${n === 1 ? "" : "s"}</span>` : ""}`; }
    tip.style.left = r.left - s.left + r.width / 2 + "px"; tip.style.top = r.top - s.top + "px"; tip.hidden = false;
  };

  private curveBend = new Map<string, number>();
  private curve(a: number[], b: number[], key: string) {
    const k = this.curveBend.get(key) ?? 0; this.curveBend.set(key, k + 1);
    const dx = b[0] - a[0], dy = b[1] - a[1], s = (k % 2 ? -1 : 1) * (0.1 + 0.08 * k), c = [(a[0] + b[0]) / 2 - dy * s, (a[1] + b[1]) / 2 + dx * s];
    return Array.from({ length: 29 }, (_, i): [number, number] => { const t = i / 28; return [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]]; });
  }
  /** Shorten the line by g at its end. */
  private clip(pts: [number, number][], g: number): [number, number][] {
    let acc = 0;
    for (let i = pts.length - 1; i > 0; i--) {
      const [x1, y1] = pts[i], [x0, y0] = pts[i - 1], d = Math.hypot(x1 - x0, y1 - y0);
      if (acc + d >= g) { const t = (g - acc) / d; return [...pts.slice(0, i), [x1 + (x0 - x1) * t, y1 + (y0 - y1) * t]]; }
      acc += d;
    }
    return pts;
  }
  /** End the line where it enters a box, so its arrowhead is not hidden under the markers. */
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
    const x = v.index, place = (id: string) => x.place.get(id)!, rows = v.rows, b = v.batch, play = v.play;
    this.chart.setOption({ geo: { ...this.geoBox(), center: cam.center, zoom: cam.zoom } });
    const o = this.px([0, 0]), k = (this.px([100, 0])[0] - o[0]) / 100; // pixels per land unit
    this.streets.update(o, k, this.chart.getWidth(), this.chart.getHeight());
    const hi = rows.find((r) => r.id === (v.hov ?? v.sel)), foc = hi ? null : this.hp ?? v.plc, any = !!hi || !!foc, calm = !any && !b && k <= CITY, quiet = !b && !v.plc && k <= CITY, ends = hi ? [hi.m.from, hi.m.to] : foc ? [foc] : [];
    const rel = new Set(foc ? rows.filter((r) => touches(r, foc)).flatMap((r) => [r.m.from, r.m.to]) : []); // the place in focus and what it moved with
    // what moves in the illustrated look: with a movement or place picked or hovered, only its own comets and warnings; otherwise all of them
    const art = this.look === "illustrated", scope = new Set(art ? rows.filter((r) => (hi ? r === hi : !foc || touches(r, foc))) : []), hot = new Set([...scope].filter((r) => r.b.status !== "Active").flatMap((r) => [r.m.from, r.m.to]));
    const act: Record<string, { n: number; in: number; out: number; bad?: string }> = {}, hold = b ? onHand(b) : null, tr: Record<string, number> = {};
    for (const r of rows) for (const [i, d] of [[r.m.from, "out"], [r.m.to, "in"]] as const) { const a = (act[i] ??= { n: 0, in: 0, out: 0 }); a.n++; if (r.b.status !== "Active" && a.bad !== "Recalled") a.bad = r.b.status; if (transit(r.m) && d === "in") tr[i] = (tr[i] ?? 0) + r.m.qty; else a[d] += r.m.qty; }
    const held = new Map([...v.held].reverse().map((h) => [h.at, h.b.status])); // recalled comes first in the list, so it wins here
    const badOf = (id: string) => (act[id]?.bad === "Recalled" ? "Recalled" : held.get(id) ?? act[id]?.bad);
    // places, grouped into clusters where they would overlap
    const prio = (a: { ring: number; act: number; n: number }) => a.ring * 1e6 + a.act * 1e3 + a.n;
    const items = x.data.places.filter((p) => onMap(x, p.id)).map((p) => { const a = act[p.id], [px, py] = this.px(xy(p)); return { id: p.id, shape: shapeOf(p), x: px, y: py, act: a || held.has(p.id) ? 1 : 0, n: a?.n ?? 0, ring: ends.includes(p.id) ? 1 : 0 }; }).sort((a, c) => c.act - a.act || c.n - a.n); // not by what is hovered: that must never move a marker
    const web = cam.zoom >= MAXZ * 0.98, groups = spots(items, this.look, web).map((m) => ({ m })); // web: only at the zoom limit, where zooming further gets nowhere, places still touching get leader lines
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
    const badIn = (ms: typeof items) => (ms.some((m) => badOf(m.id) === "Recalled") ? "Recalled" : ms.some((m) => badOf(m.id)) ? "Expired" : ""), warnHtml = (bad: Status | "") => (bad ? `<span class="st">${svg(STATUS_ICON[bad], 14)}${bad} batch</span>` : "");
    for (const g of groups) {
      // one marker per category; a picked place stands beside the others of its category
      const marks = shapesOf(g.m).flatMap((s) => { const ms = g.m.filter((m) => m.shape === s), own = ms.filter((m) => picked.has(m.id)), rest = ms.filter((m) => !picked.has(m.id)); return [...own.map((m) => [m]), ...(rest.length ? [rest] : [])]; });
      const lay = block(marks.map((ms) => ms[0].shape), this.look), mixed = marks.length > 1, { x: gx, y: gy } = g.m[0], area = [gx - lay.box[0], gy - lay.box[1], 2 * lay.box[0], lay.box[1] + lay.box[2]]; boxes.push(area);
      marks.forEach((ms, mi) => {
        const lead = ms[0], single = ms.length === 1, ids = ms.map((m) => m.id), key = single ? lead.id : "c:" + ids.join(), isAct = ms.some((m) => m.act), ring = ms.some((m) => m.ring), dim = any && !ring && !ms.some((m) => rel.has(m.id)), lp = place(lead.id), px = gx + lay.at[mi][0], py = gy + lay.at[mi][1];
        const [tw, tu, td] = reach(lead.shape, this.look).map((v) => v * lay.k); for (const i of ids) stand.set(i, { at: [px, py], tile: [px - tw, py - tu, 2 * tw, tu + td], block: area, key });
        const n = this.node(key, () => `<button type="button" class="t-pin${lead.shape === "Branch" ? " hub" : ""}" style="${reach(lead.shape, this.look).map((v, i) => `--b${"wud"[i]}:${v}px`).join(";")}" ${single ? `data-place="${lead.id}"` : `data-cl="${ids.join()}"`}>${marker(lead.shape, this.look)}<span class="t-bdg">!</span>${single ? "" : `<span class="t-cnt">${ids.length}</span>`}</button><div class="t-lab off r"></div>`);
        used.add(key); n.el.hidden = false; n.el.style.transform = `translate(${px}px,${py}px)`;
        const { pin } = n, bad = badIn(ms);
        pin.setAttribute("aria-label", (single ? lp.name : this.count(ids)) + (bad ? `, ${bad.toLowerCase()} batch` : ""));
        pin.classList.toggle("in", mixed); pin.classList.toggle("idle", !isAct && !ring); pin.classList.toggle("sel", ring); pin.classList.toggle("warn", !!bad); n.el.classList.toggle("dim", dim);
        const h = ms.some((m) => hot.has(m.id)); if (h && !pin.classList.contains("hot")) pin.style.setProperty("--at", -(performance.now() % 2400) + "ms"); pin.classList.toggle("hot", h); // every warning ripples in step, whenever it started
        pin.querySelector<HTMLElement>(".t-bdg")!.hidden = !art || !bad || !!b;
        const dw = !!play && ids.includes(play.to);
        if (dw && n.dw !== play!.n) { pin.classList.remove("dwell"); void pin.offsetWidth; pin.style.setProperty("--step", play!.step + "ms"); pin.classList.add("dwell"); n.dw = play!.n; } else if (!dw && n.dw != null) { pin.classList.remove("dwell"); n.dw = null; }
        const a = act[lead.id], named = single && (picked.has(lead.id) || (!mixed && (ring || webbed.has(lead.id) || (isAct && (!quiet || !!bad))))); // in the country view only a warning gets a label; the rest show theirs on hover
        const html = !named ? "" : `<b>${esc(lp.name)}</b>` + (b && hold?.[lead.id] != null ? `<span class="q">${f(hold[lead.id])}</span>` : "") + warnHtml(bad)
          + (a ? `<span class="m">${a.in ? `<span>${svg("in", 14)}${f(a.in)}</span>` : ""}${a.out ? `<span>${svg("out", 14)}${f(a.out)}</span>` : ""}${tr[lead.id] ? `<span>${svg("swap", 14)}${f(tr[lead.id])}</span>` : ""}</span>` : "");
        say(n, html, reach(lead.shape, this.look).map((v) => v * lay.k), px, py, prio(lead), boxes.length - 1);
      });
      if (g.m.length === 1) continue;
      // one label for all of a spot, unless a picked place there has its own
      const ids = g.m.map((m) => m.id), key = "s:" + ids.join(), bad = badIn(g.m), n = this.node(key, () => `<span hidden></span><div class="t-lab off r"></div>`), cities = [...new Set(ids.map((i) => place(i).city))];
      used.add(key); n.el.style.transform = `translate(${gx}px,${gy}px)`; n.el.classList.toggle("dim", any && !g.m.some((m) => m.ring || rel.has(m.id)));
      const mvN = rows.filter((r) => ids.some((i) => touches(r, i))).length, named = !ids.some((i) => picked.has(i)) && g.m.some((m) => m.act) && (!quiet || !!bad);
      say(n, named ? `<b>${this.count(ids)}${cities.length === 1 ? " in " + esc(cities[0]) : ""}</b>${warnHtml(bad)}${mvN ? `<span class="m">${mvN} movement${mvN === 1 ? "" : "s"}</span>` : ""}` : "", lay.box, gx, gy, prio(g.m[0]), boxes.length - 1);
    }
    for (const [key, n] of this.nodes) { if (/^[cs]:/.test(key) && !used.has(key)) { n.el.remove(); this.nodes.delete(key); } else if (!used.has(key)) { n.el.hidden = true; } }
    // labels: first free side, highest priority first
    const W = this.chart.getWidth(), H = this.chart.getHeight(), taken = [...boxes];
    for (const q of vis.sort((a, c) => c.pr - a.pr)) {
      if (!q.html || !v.lay.names) { q.n.lab.classList.add("off"); continue; }
      q.n.size ??= [q.n.lab.offsetWidth, q.n.lab.offsetHeight]; const [w, h] = q.n.size, [aw, au, ad] = q.at.map((v) => v + 4);
      const sides: Record<string, number[]> = { r: [q.x + aw, q.y - h / 2, w, h], l: [q.x - aw - w, q.y - h / 2, w, h], t: [q.x - w / 2, q.y - au - h, w, h], b: [q.x - w / 2, q.y + ad, w, h] };
      const s = Object.keys(sides).find((s) => { const r = sides[s]; return r[0] > 4 && r[1] > 56 && r[0] + w < W - 4 && r[1] + h < H - 4 && !taken.some((t, j) => j !== q.i && overlap(r, t)); });
      if (s) { q.n.lab.className = "t-lab " + s; taken.push(sides[s]); } else q.n.lab.className = "t-lab off r";
    }
    // movement routes
    this.curveBend.clear();
    const tags: string[] = [], qmax = Math.max(1, ...rows.map((r) => r.m.qty)), seen = new Set<string>(), bundles = new Set<string>();
    if (v.lay.flows) for (const r of rows) {
      if (play && play.ix.get(r.id)! > play.i) continue; // not yet played
      const same = where.get(r.m.from) === where.get(r.m.to), ends2 = [r.m.from, r.m.to].map((i) => { if (!webbed.has(i)) return stand.get(i)!; const [px, py] = this.px(xy(place(i))), dot = [px - 3, py - 3, 6, 6]; return { at: [px, py], tile: dot, block: dot, key: i }; }), [pa, pc] = ends2.map((e) => e.at); // to the marker itself, which may stand beside its spot
      if (same && !(ends.includes(r.m.from) && ends.includes(r.m.to))) continue; if (Math.hypot(pa[0] - pc[0], pa[1] - pc[1]) < 22) continue;
      const pts = this.curve(pa, pc, [r.m.from, r.m.to].sort().join()), on = hi?.id === r.id, tr2 = transit(r.m), w = (1.5 + 2 * r.m.qty / qmax) * (on ? 1.4 : 1), op = any && !on ? (foc && touches(r, foc) ? 1 : 0.15) : calm ? 0.85 : 0.95; // the overview keeps its lines soft, so the warnings are seen first
      const between = (k: "tile" | "block") => { const [from, to] = ends2.map((e) => [e[k][0] - 5, e[k][1] - 5, e[k][2] + 10, e[k][3] + 10]); return this.stop(this.stop(pts, to).reverse(), from).reverse(); }, long = (p: [number, number][]) => p.reduce((t, q, i) => t + (i ? Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);
      let sp = between(same ? "tile" : "block"); if (long(sp) < 20) sp = between("tile"); // both ends stop short of the markers; blocks standing close leave no room, so there the line runs to the marker itself
      const al = Math.min(6 + w, long(sp) * 0.6), z = sp[sp.length - 1], line = this.clip(sp, al), [bx, by] = line[line.length - 1], ux = (z[0] - bx) / al || 0, uy = (z[1] - by) / al || 0, aw = al * 0.5; // the arrowhead: its length, tip, base, direction and half width
      const d = "M" + line.map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join("L");
      if (on) { const [tx, ty] = pts[14]; tags.push(`<div class="t-ftag${tr2 ? " t-dash" : ""}" style="left:${tx}px;top:${ty}px">${svg(KIND_ICON[r.m.kind], 14)}${f(r.m.qty)}${b ? " · " + dayShort(r.m.day) : ""}</div>`); }
      if (long(sp) < 8) continue; // markers side by side: no room for a line
      seen.add(r.id);
      let q = this.rts.get(r.id);
      if (!q) {
        const g = document.createElementNS(NS, "g"); g.dataset.k = r.m.kind; g.innerHTML = '<path class="t-base"/><path class="t-arr"/><path class="t-hit"/>'; this.rt.appendChild(g);
        q = { g, base: g.children[0] as SVGPathElement, tipEnd: g.children[1] as SVGPathElement, hit: g.lastElementChild as SVGPathElement, cm: document.createElementNS(NS, "svg"), pic: "", way: "", ph: Math.random(), tip: ["", ""] }; this.rts.set(r.id, q); q.cm.setAttribute("class", "t-cm"); q.cm.dataset.k = r.m.kind; this.rt.after(q.cm);
      }
      q.g.classList.remove("out"); q.hit.dataset.b = r.b.id; q.hit.dataset.m = r.id; q.tip = [route(x, r.m), `${KIND_LABEL[r.m.kind]} · ${f(r.m.qty)}${b ? " · " + dayShort(r.m.day) : ""}${tr2 ? " · in transit" : ""}`];
      for (const p of [q.base, q.hit]) p.setAttribute("d", d);
      q.tipEnd.setAttribute("d", `M${z[0].toFixed(1)} ${z[1].toFixed(1)}L${(bx - uy * aw).toFixed(1)} ${(by + ux * aw).toFixed(1)}L${(bx + uy * aw).toFixed(1)} ${(by - ux * aw).toFixed(1)}Z`);
      q.base.setAttribute("class", "t-base" + (tr2 ? " tr" : "")); q.base.setAttribute("stroke-width", String(w)); q.g.style.opacity = String(op);
      const bundle = ends2.map((e) => e.key).join(">"), run = scope.has(r) && !bundles.has(bundle); // routes between the same two markers share one comet
      if (run) bundles.add(bundle);
      this.comet(q, run, sp, long(sp), tr2, w, op);
      q.hit.setAttribute("stroke-width", "14");
    }
    for (const [key, q] of this.rts) if (!seen.has(key) && !q.g.classList.contains("out")) { q.g.classList.add("out"); this.comet(q, false); setTimeout(() => { if (q.g.classList.contains("out")) { q.g.remove(); q.cm.remove(); this.rts.delete(key); } }, 220); }
    this.el.ov.querySelectorAll(".t-ftag").forEach((t) => t.remove()); this.el.ov.insertAdjacentHTML("beforeend", tags.join(""));
    GEO.forEach(([, lng, lat], i) => { const [gx, gy] = this.px(xy({ lng, lat })); this.geo[i].style.left = gx + "px"; this.geo[i].style.top = gy + "px"; this.geo[i].hidden = !v.lay.geo || k > CITY || boxes.some((b) => overlap(b, [gx - 30, gy - 8, 60, 16])); });
    const pct = Math.round(cam.zoom * 100); if (pct !== this.lastPct) { this.lastPct = pct; this.h.zoomed(pct); }
  }
}
