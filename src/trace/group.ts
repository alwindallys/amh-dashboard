// Grouping on the map: only places of the same category merge, into one marker with a count. Where categories share a spot, their markers stand side by side.
import { reach, SHAPES, type Look, type Shape } from "./icons";

export type Item = { id: string; x: number; y: number; shape: Shape };
// px between markers of one block, px between two blocks before they join (buildings may touch a little), and the scale of a marker in a block
const ROOM: Record<Look, [gap: number, apart: number, scale: number]> = { standard: [8, 8, 0.85], mono: [8, 8, 0.85], illustrated: [4, -6, 0.75] };

/** Side by side, in two rows from four on: each marker's offset from the middle, their scale, and how far the block reaches (to each side, up, down). */
export function block(shapes: Shape[], look: Look) {
  const [GAP, , scale] = ROOM[look], n = shapes.length, k = n > 1 ? scale : 1, size = shapes.map((s) => reach(s, look).map((v) => v * k)); if (n === 1) return { at: [[0, 0]], k, box: size[0] };
  const cols = n < 4 ? n : Math.ceil(n / 2), at: number[][] = []; let y = 0, half = 0;
  for (let i = 0; i < n; i += cols) {
    const row = size.slice(i, i + cols), wide = row.reduce((t, r) => t + 2 * r[0] + GAP, -GAP); let x = -wide / 2;
    y += Math.max(...row.map((r) => r[1])); for (const r of row) { at.push([x + r[0], y]); x += 2 * r[0] + GAP; }
    y += Math.max(...row.map((r) => r[2])) + GAP; half = Math.max(half, wide / 2);
  }
  const mid = (y - GAP) / 2; return { at: at.map(([x, y]) => [x, y - mid]), k, box: [half, mid, mid] };
}
export const shapesOf = (m: Item[]) => SHAPES.filter((s) => m.some((i) => i.shape === s));

/** Places that stand too close together share a spot, at its first (most important) place. apart: only what truly touches, for the zoom limit. */
export function spots<T extends Item>(items: T[], look: Look, apart = false): T[][] {
  const out: T[][] = [], room = ROOM[look][1];
  for (const it of items) { const g = out.find((g) => Math.hypot(g[0].x - it.x, g[0].y - it.y) < 30); if (g) g.push(it); else out.push([it]); }
  if (apart) return out;
  const hit = (a: T[], b: T[]) => { const [aw, au, ad] = block(shapesOf(a), look).box, [bw, bu, bd] = block(shapesOf(b), look).box, dx = Math.abs(a[0].x - b[0].x), dy = b[0].y - a[0].y; return dx < aw + bw + room && dy < ad + bu + room && -dy < au + bd + room; };
  for (let again = true; again;) { // a joined block is larger, so look again until none collide
    again = false;
    for (let i = 0; i < out.length; i++) for (let j = out.length - 1; j > i; j--) if (hit(out[i], out[j])) { out[i].push(...out.splice(j, 1)[0]); again = true; }
  }
  return out;
}
