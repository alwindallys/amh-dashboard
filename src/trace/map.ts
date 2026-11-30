// The Trace map: white land as an ECharts SVG map, with the camera as its geo center and zoom. Places are HTML over the chart (so they stay keyboard reachable),
// movements are an SVG layer under the places, so their dashes run in CSS and are not redrawn each frame. Imperative on purpose: it is driven by set(view), not by React renders.
import { GeoComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { onHand, type Place } from "../library/port/traceabilitySample";
import { KIND_ICON, PLACE_ICON, STATUS_ICON, svg } from "./icons";
import { dayShort, KIND_LABEL, PLACE_LABEL, placeName, route, touches, transit, type Index, type Row } from "./model";

echarts.use([GeoComponent, CanvasRenderer]);

export type Camera = { center: [number, number]; zoom: number };
export type Layers = { flows: boolean; names: boolean; geo: boolean };
export type MapView = {
  index: Index; rows: Row[]; batch: Row["b"] | null; plc: string | null;
  hov: string | null; sel: string | null; // a hovered row lights its route, else the selected one
  play: { i: number; n: number; step: number; to: string; ix: Map<string, number> } | null; // a lifetime being played shows only what has already happened
  lay: Layers; left: boolean; right: boolean; // which cards cover the map
};
export type MapHandlers = { openPlace(id: string): void; openBatch(bid: string, mid: string): void; roamed(): void; zoomed(percent: number): void };

const MW = 1600, MH = 780, MAXZ = 200, NS = "http://www.w3.org/2000/svg";
const SCHEME = { light: { sea: "#eef1f5", land: "#fff", edge: "#cdd9df", shadow: "rgba(77,101,116,.2)" }, dark: { sea: "#0f1013", land: "#1b1b1f", edge: "#2f2f35", shadow: "rgba(0,0,0,.5)" } };
const GEO: [string, number, number][] = [["Sumatra", 101.3, -0.2], ["Kalimantan", 114, 0.2], ["Sulawesi", 121.2, -2.3], ["Java", 110.2, -7.9], ["Papua", 137.5, -4.3]];
const xy = (p: { lat: number; lng: number }): [number, number] => [(p.lng - 91) / 52 * MW, (10.5 - p.lat) / 23.8 * MH];
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const f = (n: number) => n.toLocaleString("en-US");
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// a comet is 24 overlapping dashes (long and faint behind, short and strong at the head) that run along a route; the line itself fades in toward its end, so direction reads without arrowheads
const CM = Array.from({ length: 24 }, (_, i): [number, number, number] => [3 + 52 * (i / 23) ** 1.5, 0.09, 1 - i / 23]); // [length, opacity, head-ness]
const cw = (w: number, t: number) => w * (0.55 + 0.45 * t) + 1.1 * t;
export const cometStyle = (len: number, slow: boolean, k = 1, ph = 0) => { const v = slow ? 55 : 120, D = len + 58 * k + v * 1.1, dur = D / v; return CM.map(([L]) => `--L:${(L * k).toFixed(1)};--b:${(L * k - D).toFixed(1)};--dur:${dur.toFixed(2)}s;--del:${(-ph * dur).toFixed(2)}s`); };
let sn = 0;
// the key's little line: the same comet, short
export const swatch = (dash: boolean, w = 2, len = 20) => {
  const c = dash ? "#4a6a9c" : "#1c2230", id = "tsg" + ++sn, d = "M0 8H" + len, cs = cometStyle(len, dash, Math.min(1, len / 90), 0.15);
  return `<svg class="t-sw" width="${len}" height="16" aria-hidden="true"><defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${len}" y2="0"><stop offset="0" stop-color="${c}" stop-opacity=".1"/><stop offset="1" stop-color="${c}" stop-opacity=".9"/></linearGradient></defs><path class="t-base${dash ? " tr" : ""}" d="${d}" stroke="url(#${id})" stroke-width="${w}" style="opacity:${dash ? 1 : 0.45}"/>${CM.map(([, a, t], i) => `<path class="t-cm" d="${d}" stroke="${c}" stroke-width="${cw(w, t).toFixed(2)}" style="${cs[i]};opacity:${a}"/>`).join("")}</svg>`;
};

type N = { el: HTMLElement; pin: HTMLElement; lab: HTMLElement; size?: [number, number]; html?: string; dw?: number | null };
type R = { g: SVGGElement; gr: SVGLinearGradientElement; base: SVGPathElement; cm: SVGPathElement[]; hit: SVGPathElement; ph: number; tip: [string, string] };
const pinCls = (k: Place["kind"]) => (k === "principal" || k === "disposal" ? "sq" : k === "outlet" ? "sm" : ""); // round = holds stock (branch, outlet), square = outside the network (principal, disposal)
const overlap = (a: number[], b: number[]) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

export class TraceMap {
  private chart: echarts.ECharts;
  private view!: MapView;
  private cam: Camera | null = null;
  private nodes = new Map<string, N>();
  private rts = new Map<string, R>();
  private hp: string | null = null;
  private raf = 0;
  private rid = 0;
  private rt: SVGSVGElement;
  private defs: SVGDefsElement;
  private geo: HTMLElement[];
  private dark = false;
  private mq = matchMedia("(prefers-color-scheme: dark)");
  private ro: ResizeObserver;
  private off: (() => void)[] = [];
  private lastPct = -1;
  private legs: SVGGElement;

  constructor(private el: { chart: HTMLElement; ov: HTMLElement; tip: HTMLElement; stage: HTMLElement }, private land: string, private h: MapHandlers) {
    this.dark = this.mq.matches;
    this.chart = echarts.init(el.chart);
    this.paint();
    this.mq.addEventListener("change", this.scheme);
    this.geo = GEO.map(([n]) => { const e = document.createElement("div"); e.className = "t-geo"; e.textContent = n; el.ov.appendChild(e); return e; });
    el.ov.insertAdjacentHTML("afterbegin", '<svg class="t-rt" aria-hidden="true"><defs></defs></svg>');
    this.rt = el.ov.firstElementChild as SVGSVGElement; this.defs = this.rt.firstElementChild as SVGDefsElement;
    this.legs = document.createElementNS(NS, "g"); this.legs.setAttribute("class", "t-legs"); this.rt.appendChild(this.legs);
    this.rt.addEventListener("animationend", (e) => { if (e.animationName === "t-draw") ((e.target as Element).parentNode as Element).classList.remove("new"); });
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
    this.ro = new ResizeObserver(() => { if (!el.chart.clientWidth) return; this.chart.resize(); if (this.view) { this.cam ??= this.home(); this.render(); } });
    this.ro.observe(el.stage);
  }

  dispose() { cancelAnimationFrame(this.raf); this.ro.disconnect(); this.mq.removeEventListener("change", this.scheme); this.chart.dispose(); this.el.ov.replaceChildren(); this.nodes.clear(); this.rts.clear(); }

  // ---- the sheet and the colours
  private scheme = () => { this.dark = this.mq.matches; this.paint(); this.render(); };
  private paint() {
    const c = SCHEME[this.dark ? "dark" : "light"], name = this.dark ? "trace-dark" : "trace-light", MWs = MW;
    // the sheet cuts neighbouring land with straight edges; stacked sea-coloured bands fade them out
    const fade = Array.from({ length: 16 }, (_, i) => { const w = 3 * (16 - i), o = ((i + 1) / 16).toFixed(3); return `<g fill="${c.sea}" fill-opacity="${o}" stroke="none"><rect x="0" y="0" width="${w}" height="${MH}"/><rect x="${MWs - w}" y="0" width="${w}" height="${MH}"/><rect x="0" y="0" width="${MWs}" height="${w}"/><rect x="0" y="${MH - w}" width="${MWs}" height="${w}"/></g>`; }).join("");
    echarts.registerMap(name, { svg: `<svg xmlns="${NS}" viewBox="0 0 ${MW} ${MH}"><path name="land" d="${this.land}"/>${fade}</svg>` });
    this.chart.setOption({
      animation: false, backgroundColor: c.sea,
      geo: { map: name, roam: true, scaleLimit: { min: 0.4, max: MAXZ }, center: this.cam?.center ?? [MW / 2, MH / 2], zoom: this.cam?.zoom ?? 1, itemStyle: { areaColor: c.land, borderColor: c.edge, borderWidth: 0.8, shadowBlur: 3, shadowColor: c.shadow, shadowOffsetY: 1 }, emphasis: { disabled: true }, select: { disabled: true }, tooltip: { show: false } },
      series: [],
    });
  }
  // ECharts stretches the map to fill its box, so give it a box with the sheet's own proportions
  private geoBox() { const W = this.chart.getWidth(), H = this.chart.getHeight(), s = Math.min((W - 48) / MW, (H - 80) / MH), w = MW * s, h = MH * s; return { left: (W - w) / 2, top: (H - h) / 2, width: w, height: h }; }
  private px = (p: number[]) => this.chart.convertToPixel({ geoIndex: 0 }, p) as number[];

  // ---- the camera
  fit(pts: [number, number][], minZ = 0.4, maxZ = 5): Camera {
    const W = this.chart.getWidth(), H = this.chart.getHeight(), l = this.view?.left ? 372 : 0, r = this.view?.right ? 396 : 0, s0 = Math.min((W - 48) / MW, (H - 80) / MH);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const aw = Math.max(W - l - r - 200, 160), ah = Math.max(H - 124 - 140, 120), zoom = Math.min(maxZ, Math.max(minZ, Math.min(aw / (Math.max(x1 - x0, 12) * s0), ah / (Math.max(y1 - y0, 12) * s0))));
    const k = s0 * zoom, cx = l + (W - l - r) / 2, cy = 60 + (H - 124) / 2;
    return { center: [(x0 + x1) / 2 + (W / 2 - cx) / k, (y0 + y1) / 2 + (H / 2 - cy) / k], zoom };
  }
  fitPlaces(ids: string[]) { return this.fit(ids.map((i) => xy(this.view.index.place.get(i)!))); }
  home(): Camera {
    const v = this.view, ids = [...new Set([...v.rows.flatMap((x) => [x.m.from, x.m.to]), ...(v.plc ? [v.plc] : [])])];
    return this.fit(ids.length ? ids.map((i) => xy(v.index.place.get(i)!)) : [[0, 0], [MW, MH]]);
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
  flyHome() { this.flyTo(this.home()); }
  flyToRow(x: Row) { this.flyTo(this.fitPlaces([x.m.from, x.m.to])); }
  zoomBy(k: number) { if (this.cam) this.flyTo({ center: this.cam.center, zoom: Math.min(MAXZ, Math.max(0.4, this.cam.zoom * k)) }); }

  set(view: MapView) { this.view = view; if (!this.cam && this.chart.getWidth()) this.cam = this.home(); this.render(); }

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
    if (t!.dataset.place) { const p = x.place.get(t!.dataset.place)!, n = this.view.rows.filter((r) => touches(r, p.id)).length; tip.innerHTML = `<b>${esc(p.name)}</b><span>${svg(PLACE_ICON[p.kind], 14)}${PLACE_LABEL[p.kind]} · ${esc(p.city)}</span>${n ? `<span>${n} movement${n === 1 ? "" : "s"}</span>` : ""}`; }
    else { const ids = t!.dataset.cl!.split(","); tip.innerHTML = `<b>${ids.length} places</b><span>${esc([...new Set(ids.map((i) => x.place.get(i)!.city))].slice(0, 3).join(", "))}</span>`; }
    tip.style.left = r.left - s.left + r.width / 2 + "px"; tip.style.top = r.top - s.top + "px"; tip.hidden = false;
  };

  private curveBend = new Map<string, number>();
  private curve(a: number[], b: number[], key: string) {
    const k = this.curveBend.get(key) ?? 0; this.curveBend.set(key, k + 1);
    const dx = b[0] - a[0], dy = b[1] - a[1], s = (k % 2 ? -1 : 1) * (0.1 + 0.08 * k), c = [(a[0] + b[0]) / 2 - dy * s, (a[1] + b[1]) / 2 + dx * s];
    return Array.from({ length: 29 }, (_, i): [number, number] => { const t = i / 28; return [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]]; });
  }
  // stop the line `g` units before its end; returns the shortened line
  private clip(pts: [number, number][], g: number): [number, number][] {
    let acc = 0;
    for (let i = pts.length - 1; i > 0; i--) {
      const [x1, y1] = pts[i], [x0, y0] = pts[i - 1], d = Math.hypot(x1 - x0, y1 - y0);
      if (acc + d >= g) { const t = (g - acc) / d; return [...pts.slice(0, i), [x1 + (x0 - x1) * t, y1 + (y0 - y1) * t]]; }
      acc += d;
    }
    return pts;
  }
  private node(key: string, make: () => string): N {
    let n = this.nodes.get(key);
    if (!n) { const el = document.createElement("div"); el.className = "t-nd"; el.innerHTML = make(); this.el.ov.appendChild(el); n = { el, pin: el.firstElementChild as HTMLElement, lab: el.lastElementChild as HTMLElement }; this.nodes.set(key, n); }
    return n;
  }

  render() {
    const v = this.view, cam = this.cam; if (!v || !cam || !this.chart.getWidth()) return;
    const x = v.index, place = (id: string) => x.place.get(id)!, rows = v.rows, b = v.batch, play = v.play;
    this.chart.setOption({ geo: { ...this.geoBox(), center: cam.center, zoom: cam.zoom } });
    const o = this.px([0, 0]), k = (this.px([100, 0])[0] - o[0]) / 100; // pixels per land unit
    const hi = rows.find((r) => r.id === (v.hov ?? v.sel)), foc = hi ? null : this.hp ?? v.plc, any = !!hi || !!foc, ends = hi ? [hi.m.from, hi.m.to] : foc ? [foc] : [];
    const rel = new Set(foc ? rows.filter((r) => touches(r, foc)).flatMap((r) => [r.m.from, r.m.to]) : []); // the place in focus and what it moved with
    const act: Record<string, { n: number; in: number; out: number; bad?: string }> = {}, hold = b ? onHand(b) : null, tr: Record<string, number> = {};
    for (const r of rows) for (const [i, d] of [[r.m.from, "out"], [r.m.to, "in"]] as const) { const a = (act[i] ??= { n: 0, in: 0, out: 0 }); a.n++; if (r.b.status !== "Active" && a.bad !== "Recalled") a.bad = r.b.status; if (transit(r.m) && d === "in") tr[i] = (tr[i] ?? 0) + r.m.qty; else a[d] += r.m.qty; }
    // places, grouped into clusters where they would overlap
    const prio = (a: { ring: number; act: number; n: number }) => a.ring * 1e6 + a.act * 1e3 + a.n;
    const items = x.data.places.map((p) => { const a = act[p.id], [px, py] = this.px(xy(p)); return { id: p.id, x: px, y: py, act: a ? 1 : 0, n: a?.n ?? 0, ring: ends.includes(p.id) ? 1 : 0 }; }).sort((a, c) => prio(c) - prio(a));
    const groups: { m: typeof items }[] = [], web = this.cam!.zoom >= MAXZ * 0.98; // only at the zoom limit, where zooming further gets nowhere, places still touching get leader lines
    for (const it of items) { const g = groups.find((g) => (web || (!it.ring && !g.m[0].ring)) && Math.hypot(g.m[0].x - it.x, g.m[0].y - it.y) < 22); if (g) g.m.push(it); else groups.push({ m: [it] }); }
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
    const used = new Set<string>(), vis: { n: N; x: number; y: number; html: string; pr: number }[] = [];
    for (const g of groups) {
      const lead = g.m[0], single = g.m.length === 1, ids = g.m.map((m) => m.id), key = single ? lead.id : "c:" + ids.join(), isAct = g.m.some((m) => m.act), ring = g.m.some((m) => m.ring), dim = any && !ring && !g.m.some((m) => rel.has(m.id));
      const mvN = rows.filter((r) => ids.some((i) => touches(r, i))).length, lp = place(lead.id);
      const n = this.node(key, () => single
        ? `<button type="button" class="t-pin ${pinCls(lp.kind)}" data-place="${lead.id}" aria-label="${esc(lp.name)}">${svg(PLACE_ICON[lp.kind], 14)}<span class="t-bdg"></span></button><div class="t-lab off r"></div>`
        : `<button type="button" class="t-pin cl" data-cl="${ids.join()}" aria-label="${ids.length} places"></button><div class="t-lab off r"></div>`);
      used.add(key); n.el.hidden = false; n.el.style.transform = `translate(${lead.x}px,${lead.y}px)`;
      const { pin, lab } = n;
      pin.classList.toggle("idle", !isAct && !ring); pin.classList.toggle("ring", !!ring); pin.classList.toggle("warn", g.m.some((m) => act[m.id]?.bad)); n.el.classList.toggle("dim", dim);
      const dw = !!play && ids.includes(play.to);
      if (dw && n.dw !== play!.n) { pin.classList.remove("dwell"); void pin.offsetWidth; pin.style.setProperty("--step", play!.step + "ms"); pin.classList.add("dwell"); n.dw = play!.n; } else if (!dw && n.dw != null) { pin.classList.remove("dwell"); n.dw = null; }
      if (!single) { const ks = new Set(ids.map((i) => place(i).kind)); pin.innerHTML = svg(ks.size === 1 ? PLACE_ICON[[...ks][0]] : "layers", 12, 2) + ids.length; } // same kind: that kind's icon; mixed: the stack glyph else { const bd = pin.querySelector<HTMLElement>(".t-bdg")!, c = act[lead.id]?.n ?? 0; bd.textContent = String(c); bd.hidden = !c || !!b; }
      let html = "";
      if (single) {
        const a = act[lead.id];
        if (isAct || ring || webbed.has(lead.id)) html = `<b>${esc(lp.name)}</b>` + (b && hold?.[lead.id] != null ? `<span class="q">${f(hold[lead.id])}</span>` : "") + (a?.bad ? `<span class="st">${svg(STATUS_ICON[a.bad as keyof typeof STATUS_ICON], 14)}${a.bad} batch</span>` : "")
          + (a ? `<span class="m">${a.in ? `<span>${svg("in", 14)}${f(a.in)}</span>` : ""}${a.out ? `<span>${svg("out", 14)}${f(a.out)}</span>` : ""}${tr[lead.id] ? `<span>${svg("swap", 14)}${f(tr[lead.id])}</span>` : ""}</span>` : "");
      } else if (isAct || ring) {
        const bd =g.m.some((m) => act[m.id]?.bad === "Recalled") ? "Recalled" : g.m.some((m) => act[m.id]?.bad) ? "Expired" : "";
        const cities = [...new Set(ids.map((i) => place(i).city))]; // the pin's number counts places here, not movements, so the label says so
        html = `<b>${ids.length} places${cities.length === 1 ? " in " + esc(cities[0]) : ""}</b>${bd ? `<span class="st">${svg(STATUS_ICON[bd], 14)}${bd} batch</span>` : ""}<span class="m">${mvN} movement${mvN === 1 ? "" : "s"}</span>`;
      }
      if (n.html !== html) { lab.innerHTML = html; n.html = html; n.size = undefined; }
      vis.push({ n, x: lead.x, y: lead.y, html, pr: prio(lead) });
    }
    for (const [key, n] of this.nodes) { if (key.startsWith("c:") && !used.has(key)) { n.el.remove(); this.nodes.delete(key); } else if (!used.has(key)) { n.el.hidden = true; } }
    // labels: first free side, highest priority first
    const W = this.chart.getWidth(), H = this.chart.getHeight(), taken: number[][] = vis.map((q) => [q.x - 14, q.y - 14, 28, 28]), own = new Map(vis.map((q, i) => [q, i]));
    for (const q of vis.sort((a, c) => c.pr - a.pr)) {
      if (!q.html || !v.lay.names) { q.n.lab.classList.add("off"); continue; }
      q.n.size ??= [q.n.lab.offsetWidth, q.n.lab.offsetHeight]; const [w, h] = q.n.size, i = own.get(q)!;
      const sides: Record<string, number[]> = { r: [q.x + 19, q.y - h / 2, w, h], l: [q.x - 19 - w, q.y - h / 2, w, h], t: [q.x - w / 2, q.y - 19 - h, w, h], b: [q.x - w / 2, q.y + 19, w, h] };
      const s = Object.keys(sides).find((s) => { const r = sides[s]; return r[0] > 4 && r[1] > 56 && r[0] + w < W - 4 && r[1] + h < H - 4 && !taken.some((t, j) => j !== i && overlap(r, t)); });
      if (s) { q.n.lab.className = "t-lab " + s; taken.push(sides[s]); } else q.n.lab.className = "t-lab off r";
    }
    // movement routes
    this.curveBend.clear();
    const tags: string[] = [], qmax = Math.max(1, ...rows.map((r) => r.m.qty)), seen = new Set<string>();
    if (v.lay.flows) for (const r of rows) {
      if (play && play.ix.get(r.id)! > play.i) continue; // not yet played
      const pa = this.px(xy(place(r.m.from))), pc = this.px(xy(place(r.m.to)));
      if (where.get(r.m.from) === where.get(r.m.to) && !(ends.includes(r.m.from) && ends.includes(r.m.to))) continue; if (Math.hypot(pa[0] - pc[0], pa[1] - pc[1]) < 22) continue;
      const pts = this.curve(pa, pc, [r.m.from, r.m.to].sort().join()), on = hi?.id === r.id, tr2 = transit(r.m), w = (1.4 + 2.6 * r.m.qty / qmax) * (on ? 1.4 : 1), col = tr2 ? "#4a6a9c" : this.dark ? "#d8dee9" : "#1c2230", op = any && !on ? (foc && touches(r, foc) ? 0.8 : 0.15) : tr2 ? 0.9 : 0.6;
      const len = pts.reduce((t, p, i) => t + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0), tg = Math.min(16, len * 0.3);
      const sp = this.clip(this.clip(pts, tg).reverse(), tg).reverse(), d = "M" + sp.map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join("L"), a = sp[0], z = sp[sp.length - 1]; // both ends stop short of the places
      if (on) { const [tx, ty] = pts[14]; tags.push(`<div class="t-ftag${tr2 ? " dash" : ""}" style="left:${tx}px;top:${ty}px">${svg(KIND_ICON[r.m.kind], 14)}${f(r.m.qty)}${b ? " · " + dayShort(r.m.day) : ""}</div>`); }
      seen.add(r.id);
      let q = this.rts.get(r.id);
      if (!q) {
        const g = document.createElementNS(NS, "g"), gr = document.createElementNS(NS, "linearGradient"); g.setAttribute("class", "new");
        g.innerHTML = '<path class="t-base" pathLength="1"/>' + '<path class="t-cm"/>'.repeat(CM.length) + '<path class="t-hit"/>';
        gr.id = "trg" + ++this.rid; gr.setAttribute("gradientUnits", "userSpaceOnUse"); gr.innerHTML = '<stop offset="0" stop-opacity=".1"/><stop offset="1" stop-opacity=".9"/>'; this.defs.appendChild(gr); this.rt.appendChild(g);
        q = { g, gr, base: g.children[0] as SVGPathElement, cm: [...g.children].slice(1, 1 + CM.length) as SVGPathElement[], hit: g.lastElementChild as SVGPathElement, ph: Math.random(), tip: ["", ""] }; this.rts.set(r.id, q);
      }
      q.g.classList.remove("out"); q.hit.dataset.b = r.b.id; q.hit.dataset.m = r.id; q.tip = [route(x, r.m), `${KIND_LABEL[r.m.kind]} · ${f(r.m.qty)}${b ? " · " + dayShort(r.m.day) : ""}${tr2 ? " · in transit" : ""}`];
      for (const p of [q.base, ...q.cm, q.hit]) p.setAttribute("d", d);
      q.gr.setAttribute("x1", String(a[0])); q.gr.setAttribute("y1", String(a[1])); q.gr.setAttribute("x2", String(z[0])); q.gr.setAttribute("y2", String(z[1])); for (const s of q.gr.children) s.setAttribute("stop-color", col);
      q.base.setAttribute("class", "t-base" + (tr2 ? " tr" : "")); q.base.setAttribute("stroke", `url(#${q.gr.id})`); q.base.setAttribute("stroke-width", String(w)); q.base.style.opacity = String(op * (tr2 ? 1 : 0.45));
      const cs = cometStyle(len - 2 * tg, tr2, Math.min(1, (len - 2 * tg) / 90), q.ph);
      q.cm.forEach((p, i) => { p.setAttribute("stroke", col); p.setAttribute("stroke-width", cw(w, CM[i][2]).toFixed(2)); p.setAttribute("style", `${cs[i]};opacity:${(op * CM[i][1]).toFixed(3)}`); });
      q.hit.setAttribute("stroke-width", "14");
    }
    for (const [key, q] of this.rts) if (!seen.has(key) && !q.g.classList.contains("out")) { q.g.classList.add("out"); setTimeout(() => { if (q.g.classList.contains("out")) { q.g.remove(); q.gr.remove(); this.rts.delete(key); } }, 220); }
    this.el.ov.querySelectorAll(".t-ftag").forEach((t) => t.remove()); this.el.ov.insertAdjacentHTML("beforeend", tags.join(""));
    GEO.forEach(([, lng, lat], i) => { const [gx, gy] = this.px(xy({ lng, lat })); this.geo[i].style.left = gx + "px"; this.geo[i].style.top = gy + "px"; this.geo[i].hidden = !v.lay.geo || k > 7; });
    const pct = Math.round(cam.zoom * 100); if (pct !== this.lastPct) { this.lastPct = pct; this.h.zoomed(pct); }
  }
}
