import { expect, it } from "vitest";
import { flight, type Camera } from "./flight";

const near = (a: Camera, b: Camera) => { for (const i of [0, 1]) expect(Math.abs(a.center[i] - b.center[i]) * b.zoom / 1000).toBeLessThan(1e-3); expect(a.zoom / b.zoom).toBeCloseTo(1, 3); }; // off by less than a thousandth of the screen
it("starts and ends where it should, also for deep zooms", () => {
  const home: Camera = { center: [500, 300], zoom: 2 }, a: Camera = { center: [520, 330], zoom: 4000 }, b: Camera = { center: [300, 100], zoom: 3000 };
  for (const [p, q] of [[home, a], [a, home], [a, b], [home, { ...home, zoom: 9 }], [home, home]]) {
    const f = flight(p, q, 1000); near(f.at(0), p); near(f.at(0.999999), q); near(f.at(1), q);
    for (let t = 0; t <= 1; t += 0.05) { const c = f.at(t); expect(Number.isFinite(c.zoom) && Number.isFinite(c.center[0])).toBe(true); }
  }
  expect(flight(a, b, 1000).at(0.5).zoom).toBeLessThan(20); // between two cities it goes out and in again
});
