import { expect, it } from "vitest";
import { cometFrames, cometRun, dashes, taper } from "./comet";

it("draws a line thin at its start and wide at its end", () => {
  const n = taper([[0, 0], [50, 0], [100, 0]], 3).match(/-?\d+(\.\d+)?/g)!.map(Number);
  expect(n.every(Number.isFinite)).toBe(true);
  const [y0, y1] = [Math.abs(n[1]), Math.abs(n[5])]; // half widths at the first and the last point
  expect(y0).toBeGreaterThan(0); expect(y1).toBeGreaterThan(y0 * 2.5);
});

it("lets the comet leave whole and fade on arrival, never squashed", () => {
  const { k, D } = cometRun(200, false), fr = cometFrames([[0, 0], [100, 0], [200, 0]], 200, k, D);
  expect(fr.every((f) => /scale\([\d.]+\)$/.test(String(f.transform)))).toBe(true); // one factor for both directions
  expect([fr[0].opacity, fr[fr.length - 1].opacity]).toEqual([0, 0]);
  expect(fr[fr.length - 1].transform).toContain("translate(200.0px,0.0px)"); expect(fr[fr.length - 1].transform).toContain("scale(1.000)");
});

it("fits the comet to a short line and never rushes it", () => {
  for (const len of [19, 60, 114, 558]) { const { k, D, ms } = cometRun(len, false); expect(55 * k).toBeLessThanOrEqual(len / 2 + 0.01); expect(len / D * ms).toBeGreaterThanOrEqual(999); }
});

it("dashes a line in transit from its start to its end, and makes only the dashes in view", () => {
  const count = (d: string) => d.split("M").length - 1, line = dashes([[0, 50], [60, 50], [200, 50]], 3, [400, 100]), xs = line.match(/-?\d+(\.\d+)? \d+(\.\d+)?(?=[LAZ])/g)!.map((p) => +p.split(" ")[0]);
  expect(count(line)).toBe(13); expect(Math.min(...xs)).toBe(0); expect(Math.max(...xs)).toBeCloseTo(200, 0);
  expect(count(dashes([[-5e6, 50], [5e6, 50]], 3, [400, 100]))).toBeLessThan(40);
});
