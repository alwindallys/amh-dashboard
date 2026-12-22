import { describe, expect, test } from "vitest";
import { block, shapesOf, spots, type Item } from "./group";
import { reach, SHAPES } from "./icons";

const at = (id: string, x: number, y: number, shape: Item["shape"]): Item => ({ id, x, y, shape });

describe.each(["standard", "mono", "illustrated"] as const)("%s look", (look) => {
test("places far apart stay alone, and every place is kept once", () => {
  const items = [at("a", 0, 0, "Branch"), at("b", 10, 5, "Hospital"), at("c", 20, 0, "Hospital"), at("d", 600, 0, "Clinic"), at("e", 40, 20, "Wholesaler")];
  const got = spots(items, look);
  expect(got.map((g) => g.map((i) => i.id).sort().join())).toEqual(["a,b,c,e", "d"]);
  expect(shapesOf(got[0])).toEqual(["Branch", "Hospital", "Wholesaler"]); // the two hospitals are one marker
});
test("blocks never cover each other", () => {
  const items = Array.from({ length: 60 }, (_, i) => at("p" + i, (i * 97) % 900, (i * 61) % 500, SHAPES[i % 5])), got = spots(items, look), room = look === "illustrated" ? -6 : 8;
  expect(got.flat().length).toBe(60);
  for (const a of got) for (const b of got) if (a !== b) { const p = block(shapesOf(a), look).box, q = block(shapesOf(b), look).box; expect(Math.abs(a[0].x - b[0].x) >= p[0] + q[0] + room || Math.abs(a[0].y - b[0].y) >= Math.min(p[1] + q[2], p[2] + q[1]) + room).toBe(true); }
});
test("markers in a block stand clear of each other and inside its reach", () => {
  for (let n = 2; n <= 5; n++) {
    const s = SHAPES.slice(0, n), { at: p, k, box: [w, u, d] } = block(s, look), r = s.map((c) => reach(c, look).map((v) => v * k));
    for (let i = 0; i < n; i++) {
      expect(p[i][0] - r[i][0] >= -w - 0.01 && p[i][0] + r[i][0] <= w + 0.01 && p[i][1] - r[i][1] >= -u - 0.01 && p[i][1] + r[i][2] <= d + 0.01).toBe(true);
      for (let j = 0; j < i; j++) expect(Math.abs(p[i][0] - p[j][0]) >= r[i][0] + r[j][0] || p[i][1] - r[i][1] >= p[j][1] + r[j][2]).toBe(true);
    }
  }
});
});
