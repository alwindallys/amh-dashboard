import { describe, expect, it, vi } from "vitest";
// Leaflet needs a browser window; these tests only look at the page model
vi.mock("../library/port/CoverageMap", () => ({ CoverageMap: () => null, sampleCoverage: () => ({ points: [] }) }));

import { dropDrafts, freshName, heights, isTemplate, load, saved, snapUp, templates, tile, widths } from "./pages";

describe("pages", () => {
  it("snaps widths up to the 12-column steps", () => {
    expect([2, 3, 4, 6, 7, 9, 10, 12].map(snapUp)).toEqual([3, 3, 6, 6, 9, 9, 12, 12]);
  });

  it("offers only the widths a panel supports", () => {
    expect(widths("coverage")).toEqual([12, 9]);
    expect(widths("territory")).toEqual([12, 9]);
    expect(widths("stock")).toEqual([12]);
  });

  it("keeps outlet coverage and outlet territory as two panels on the Customer page", () => {
    expect(templates().find((p) => p.id === "customer")!.tiles.map((t) => t.id)).toEqual(["coverage", "territory"]);
  });

  it("builds a tile with a valid height, tall by default for the map", () => {
    expect(tile("coverage").h).toBe(4);
    const t = tile("coverage", 9, 99);
    expect(t.w).toBe(9);
    expect(t.h).toBe(4);
  });

  it("holds outlet coverage and territory to 4 rows, even for a page saved with another height", () => {
    for (const id of ["coverage", "territory"]) {
      expect(heights(id)).toEqual([4]);
      for (const h of [1, 2, 3, 4]) expect(tile(id, 12, h).h).toBe(4);
    }
  });

  it("lets the stock table be 3 or 4 rows, 4 by default", () => {
    expect(heights("stock")).toEqual([3, 4]);
    expect(tile("stock").h).toBe(4);
    expect([1, 2, 3, 4].map((h) => tile("stock", 12, h).h)).toEqual([4, 4, 3, 4]);
  });

  it("survives corrupt saved data and always keeps the templates", () => {
    for (const raw of [null, "", "{", "123", '[{"id":1}]']) {
      const pages = load(raw);
      expect(pages.filter(isTemplate)).toHaveLength(2);
      expect(pages.filter((p) => !isTemplate(p))).toHaveLength(0);
    }
  });

  it("drops panels that no longer exist and never saves templates", () => {
    const raw = JSON.stringify([
      { id: "customer", name: "Hijack", tiles: [] },
      { id: "p1", name: "Mine", tiles: [{ uid: "a", id: "coverage", w: 12, h: 3 }, { uid: "b", id: "gone", w: 3, h: 1 }, { uid: "c", id: "revenue", w: 3, h: 1 }] },
    ]);
    const pages = load(raw);
    const mine = pages.find((p) => p.id === "p1")!;
    expect(mine.tiles.map((t) => t.id)).toEqual(["coverage"]);
    expect(pages.find((p) => p.id === "customer")!.name).toBe("Customer");
    expect(JSON.parse(saved(pages)).map((p: { id: string }) => p.id)).toEqual(["p1"]);
  });

  it("drops empty drafts except the one being kept", () => {
    const pages = [{ id: "a", name: "x", tiles: [], draft: true }, { id: "b", name: "y", tiles: [], draft: true }];
    expect(dropDrafts(pages, "b").map((p) => p.id)).toEqual(["b"]);
  });

  it("names new pages apart", () => {
    const at = (...names: string[]) => names.map((name, i) => ({ id: "p" + i, name, tiles: [] }));
    expect(freshName(at())).toBe("New page");
    expect(freshName(at("New page"))).toBe("New page 2");
    expect(freshName(at("New page", "New page 3"))).toBe("New page 2");
  });
});
