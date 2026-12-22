// The illustrated look's moving light on a route.
// a comet is 24 overlapping dashes (long and faint behind, short and strong at the head), drawn once as one picture and slid along a route
const CM = Array.from({ length: 24 }, (_, i): [number, number, number] => [3 + 52 * (i / 23) ** 1.5, 0.09, 1 - i / 23]), TAIL = 55; // [length, opacity, head-ness]
const cw = (w: number, t: number) => w * (0.55 + 0.45 * t) + 1.1 * t;
// lines and comets draw in currentColor: data-k names the movement kind and trace.css holds its colour
export const cometPic = (w: number, op: number, k: number) => CM.map(([L, a, t]) => `<path d="M${(-L * k).toFixed(1)} 0H0" stroke="currentColor" stroke-width="${cw(w, t).toFixed(2)}" stroke-opacity="${(op * a).toFixed(3)}"/>`).join(""); // the head is at 0,0
export const cometRun = (len: number, slow: boolean) => { const v = slow ? 55 : 120, k = Math.min(1, len / 90), D = len + 58 * k + v * 1.1; return { k, D, ms: D / v * 1000 }; }; // D: the whole trip, with a rest at the end
// the comet's way along a line: the tail grows out of the start and is drawn into the end
export const cometFrames = (pts: [number, number][], len: number, k: number, D: number): Keyframe[] => {
  const at = (s: number): [number, number] => { for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], d = Math.hypot(x1 - x0, y1 - y0); if (s <= d && d) return [x0 + (x1 - x0) * s / d, y0 + (y1 - y0) * s / d]; s -= d; } return pts[pts.length - 1]; };
  const T = TAIL * k; let last: number | null = null;
  return [...Array.from({ length: 17 }, (_, i) => len * i / 16), T, len + T / 2, len + T, D].sort((a, b) => a - b).map((s) => {
    const h = at(Math.min(s, len)), n = Math.max(0, Math.min(s, len) - Math.max(0, s - T)), from = at(Math.min(len - 0.5, Math.max(0, s - T))), to = at(Math.max(0.5, Math.min(s, len)));
    let r = Math.atan2(to[1] - from[1], to[0] - from[0]); if (last != null) r -= Math.round((r - last) / (2 * Math.PI)) * 2 * Math.PI; last = r; // never turn the long way round
    return { offset: Math.min(1, s / D), transform: `translate(${h[0].toFixed(1)}px,${h[1].toFixed(1)}px) rotate(${r.toFixed(4)}rad) scaleX(${(n / T).toFixed(3)})`, opacity: s > len ? n / T : 1 };
  });
};
