// The moving light on a route.
import type { Kind } from "../library/port/traceabilitySample";

// a comet is a droplet: 24 overlapping dashes (long and thin behind, short and slightly fuller at the round head), drawn once as one picture and slid along a route
const CM = Array.from({ length: 24 }, (_, i): [number, number, number] => [2 + 53 * (i / 23) ** 1.5, 0.04 + 0.32 * (1 - i / 23), 1 - i / 23]), TAIL = 55; // [length, opacity, head-ness]
const fit = (len: number) => Math.min(1, len / 2 / TAIL); // a short line gets a smaller droplet: at most half its length, its head less full
const cw = (w: number, t: number, k: number) => w * (0.55 + 0.45 * t) + 1.8 * k * t * t;
// lines and comets draw in currentColor: data-k names the movement kind and trace.css holds its colour
export const cometPic = (w: number, op: number, k: number) => CM.map(([L, a, t]) => `<path d="M${(-L * k).toFixed(1)} 0H0" stroke="currentColor" stroke-width="${cw(w, t, k).toFixed(2)}" stroke-opacity="${(op * a).toFixed(3)}"/>`).join(""); // the head is at 0,0
// a line tells its direction even when nothing moves: an outline that widens from a thin start to a full, round end
type Pt = [number, number];
const along = (pts: Pt[]) => { const at = [0]; pts.forEach((p, i) => { if (i) at.push(at[i - 1] + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1])); }); return at; };
const outline = (pts: Pt[], half: (i: number) => number) => {
  const side = (s: number) => pts.map(([x, y], i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, r = s * half(i); return `${(x + (b[1] - a[1]) / n * r).toFixed(2)} ${(y - (b[0] - a[0]) / n * r).toFixed(2)}`; }), e = half(pts.length - 1);
  return `M${side(1).join("L")}A${e} ${e} 0 0 1 ${side(-1).reverse().join("L")}Z`;
};
const halfAt = (w: number, share: number) => w * (0.3 + 0.9 * share) / 2;
export const taper = (pts: Pt[], w: number) => { const at = along(pts), len = at[at.length - 1] || 1; return outline(pts, (i) => halfAt(w, at[i] / len)); };
// in transit: the same tapered line in dashes. Only those in view are made, as a line across the country is millions of pixels long at street level
export const dashes = (pts: Pt[], w: number, [W, H]: Pt, on = 9, off = 7) => {
  const at = along(pts), len = at[at.length - 1], step = (len + off) / Math.max(1, Math.round((len + off) / (on + off))), out: string[] = [];
  const p = (i: number, s: number): Pt => { const t = (s - at[i - 1]) / (at[i] - at[i - 1] || 1), [a, b] = [pts[i - 1], pts[i]]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]]; if (Math.max(a[0], b[0]) < -20 || Math.min(a[0], b[0]) > W + 20 || Math.max(a[1], b[1]) < -20 || Math.min(a[1], b[1]) > H + 20) continue;
    for (let s = Math.ceil(at[i - 1] / step) * step; s < at[i]; s += step) {
      const from = p(i, s); if (from[0] < -20 || from[0] > W + 20 || from[1] < -20 || from[1] > H + 20) continue;
      const end = Math.min(len, s + step - off), ds = [from], ss = [s]; let k = i;
      for (; k < pts.length - 1 && at[k] < end; k++) if (at[k] > s) { ds.push(pts[k]); ss.push(at[k]); }
      ds.push(p(k, end)); ss.push(end); out.push(outline(ds, (n) => halfAt(w, ss[n] / len)));
    }
  }
  return out.join("");
};
// the first draw of a line is led by the same droplet, bent along the curve; trace.css moves the dashes (--l: length as a share of the line)
export const lead = CM.map(([, a]) => `<path pathLength="1" stroke="currentColor" stroke-opacity="${a}"/>`).join("");
// its size on this line, set again whenever the map moves while it draws
export const leadFit = (g: Element, w: number, len: number) => [...g.children].forEach((p, i) => { const [L, , t] = CM[i], k = fit(len); p.setAttribute("stroke-width", cw(w, t, k).toFixed(2)); (p as SVGPathElement).style.setProperty("--l", (L * k / len).toFixed(4)); });
export const cometRun = (len: number, slow: boolean) => { const v = Math.min(slow ? 55 : 120, len), k = fit(len), /* a trip takes a second or more, so a short line never blinks */ D = len + (TAIL + 3) * k + v * 1.1; return { k, D, ms: D / v * 1000 }; }; // D: the whole trip, with a rest at the end
// the key's little line: the same fading line and comet, short
export const swatch = (kind: Kind, dash = false, len = dash ? 28 : 20) => {
  const { k, D, ms } = cometRun(len, dash), id = `ts-${kind}${dash ? "-dash" : ""}`, line: Pt[] = [[0, 8], [len - 2, 8]];
  return `<svg width="${len}" height="16" aria-hidden="true"><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${len}" y2="0"><stop offset="0" stop-color="currentColor" stop-opacity=".35"/><stop offset="1" stop-color="currentColor"/></linearGradient><path class="t-base" d="${dash ? dashes(line, 2.75, [len, 16], 5, 4) : taper(line, 2.75)}" fill="url(#${id})"/></svg><svg class="t-cm" style="--to:${D.toFixed(1)}px;--dur:${ms.toFixed(0)}ms" width="1" height="1" aria-hidden="true">${cometPic(2.25, 1, k)}</svg>`;
};
// the comet's way along a line: it grows out of the start whole, never squashed, and fades where it arrives
export const cometFrames = (pts: [number, number][], len: number, k: number, D: number): Keyframe[] => {
  const at = (s: number): [number, number] => { for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], d = Math.hypot(x1 - x0, y1 - y0); if (s <= d && d) return [x0 + (x1 - x0) * s / d, y0 + (y1 - y0) * s / d]; s -= d; } return pts[pts.length - 1]; };
  const T = TAIL * k; let last: number | null = null;
  return [...Array.from({ length: 17 }, (_, i) => len * i / 16), T, len + T / 2, len + T, D].sort((a, b) => a - b).map((s) => {
    const h = at(Math.min(s, len)), n = Math.min(1, s / T), from = at(Math.max(0, Math.min(s, len) - T)), to = at(Math.max(0.5, Math.min(s, len)));
    let r = Math.atan2(to[1] - from[1], to[0] - from[0]); if (last != null) r -= Math.round((r - last) / (2 * Math.PI)) * 2 * Math.PI; last = r; // never turn the long way round
    return { offset: Math.min(1, s / D), transform: `translate(${h[0].toFixed(1)}px,${h[1].toFixed(1)}px) rotate(${r.toFixed(4)}rad) scale(${n.toFixed(3)})`, opacity: s > len ? Math.max(0, 1 - (s - len) / T) : n };
  });
};
