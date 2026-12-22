import { expect, test } from "vitest";
import { MH, MW, under } from "./streets";

const sheet = (lat: number, lng: number) => [(lng - 91) / 52 * MW, (10.5 - lat) / 23.8 * MH]; // as places are put on the map
const north = (lat: number) => Math.asinh(Math.tan(lat * Math.PI / 180)) * 180 / Math.PI; // as a street map puts them (Web Mercator)

test("streets lie under the places, across the screen and at every zoom", () => {
  const w = 1400, h = 900;
  for (const [lat, lng] of [[3.5952, 98.6722], [-6.9932, 110.4203], [-7.2575, 112.7521], [-8.6705, 115.2126]]) for (const k of [7.1, 30, 140]) {
    const c = sheet(lat, lng), o = [w / 2 - c[0] * k, h / 2 - c[1] * k], v = under(o, k, w, h), px = 512 * 2 ** v.zoom / 360;
    for (const [dx, dy] of [[0, 0], [-650, -420], [650, 420]]) { // a place this many pixels from the middle
      const p = [lng + dx / k / (MW / 52), lat - dy / k / (MH / 23.8)], at = sheet(p[1], p[0]);
      expect(Math.abs(w / 2 + (p[0] - v.center[0]) * px - (o[0] + at[0] * k))).toBeLessThan(0.1);
      expect(Math.abs(h / 2 - (north(p[1]) - north(v.center[1])) * px * v.sy - (o[1] + at[1] * k))).toBeLessThan(1.5);
    }
  }
});
