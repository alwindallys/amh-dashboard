// The way of the camera from one view to another: out, across and in again, at one even pace (van Wijk and Nuij, "Smooth and efficient zooming and panning").
export type Camera = { center: [number, number]; zoom: number };
const RHO = 1.4;
/** span: the width shown at zoom 1, in the units of center. len: how far the flight feels; at: the camera at 0 to 1. */
export function flight(a: Camera, b: Camera, span: number): { len: number; at(t: number): Camera } {
  const w0 = span / a.zoom, w1 = span / b.zoom, dx = b.center[0] - a.center[0], dy = b.center[1] - a.center[1], d = Math.hypot(dx, dy);
  if (d < 1e-4 * Math.min(w0, w1)) return { len: Math.abs(Math.log(w1 / w0)) / RHO, at: (t) => (t >= 1 ? b : { center: [a.center[0] + dx * t, a.center[1] + dy * t], zoom: a.zoom * (b.zoom / a.zoom) ** t }) };
  const r2 = RHO * RHO, r = (w: number, s: number) => -Math.asinh((w1 * w1 - w0 * w0 + s * r2 * r2 * d * d) / (2 * w * r2 * d)), r0 = r(w0, 1), len = (r(w1, -1) - r0) / RHO;
  return { len, at: (t) => {
    if (t >= 1) return b;
    const p = RHO * len * t + r0, u = w0 / (r2 * d) * (Math.cosh(r0) * Math.tanh(p) - Math.sinh(r0));
    return { center: [a.center[0] + dx * u, a.center[1] + dy * u], zoom: a.zoom * Math.cosh(p) / Math.cosh(r0) };
  } };
}
