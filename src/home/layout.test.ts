import { expect, test } from "vitest";
import { DEFAULT, fit, load, nearest, pageAt, pageRoute, span } from "./layout";
import { DEFAULT_RANGE, LAST, RISKS, generate, view } from "./data";
import { build } from "./panels";

test("load falls back, drops unknown panels and fixes sizes", () => {
  expect(load(null)).toBe(DEFAULT);
  expect(load("{bad")).toBe(DEFAULT);
  expect(load(JSON.stringify({ pi: 0, pages: [] }))).toBe(DEFAULT);
  expect(
    load(JSON.stringify({
      pi: 7,
      pages: [{
        name: "  " + "x".repeat(40),
        quiet: ["branches", "gone"],
        tiles: [{ id: "branches", size: "12w3" }, { id: "branches", size: "3w1" }, { id: "nope", size: "6w2" }, { id: "__proto__" }, { id: "revTrend", size: "12w3" }],
      }],
    })),
  ).toEqual({ pi: 0, pages: [{ name: "x".repeat(24), quiet: ["branches"], tiles: [{ id: "branches", size: "3w1" }, { id: "revTrend", size: "12w3" }] }] });
});

test("span folds narrow grids", () => {
  expect(span(3, 1100)).toBe(3);
  expect(span(3, 600)).toBe(6);
  expect(span(6, 600)).toBe(12);
  expect(span(3, 300)).toBe(12);
});

test("fit and nearest snap to an allowed size", () => {
  expect(fit("number", 12, 3)).toBe("6w1");
  expect(fit("line", 3, 1)).toBe("6w2");
  expect(nearest("line", 11, 3.2, 1100)).toBe("12w3");
  expect(nearest("number", 12, 3, 1100)).toBe("6w1");
});

test("demo data is stable and every mode generates", () => {
  expect(generate("demo")).toEqual(generate("demo"));
  expect(generate("empty").sales).toHaveLength(0);
  expect(generate("many").stock.length).toBeGreaterThan(generate("demo").stock.length * 2);
});

test("view applies filters and crossfilters, and a panel skips its own", () => {
  const d = generate("demo"), br = d.branches[0].id;
  const v = view(d, { br: [br] }, DEFAULT_RANGE, {});
  expect(v.stock.length).toBeGreaterThan(0);
  expect(v.stock.every((s) => s.br === br)).toBe(true);
  expect(v.sales.every((s) => s.br === br)).toBe(true);
  const fast = view(d, {}, DEFAULT_RANGE, { mv: "Fast moving" });
  expect(fast.stock.every((s) => s.mv === "Fast moving")).toBe(true);
  expect(view(d, {}, DEFAULT_RANGE, { mv: "Fast moving" }, { skip: "mv" }).stock.length).toBe(view(d, {}, DEFAULT_RANGE, {}).stock.length);
  const m = view(d, {}, DEFAULT_RANGE, { month: 3 });
  expect(m.asOf).toBe(3);
  expect(m.sales.every((s) => s.mi === 3)).toBe(true);
});

test("risks nest: no sales for 6 months implies 3, expiring in a year implies 18 months", () => {
  for (const s of generate("demo").stock) {
    if (RISKS.ns6(s, LAST)) expect(RISKS.ns3(s, LAST)).toBe(true);
    if (RISKS.e1(s, LAST)) expect(RISKS.e15(s, LAST)).toBe(true);
  }
});

test("page routes round-trip and unknown routes are not pages", () => {
  for (const i of [0, 1, 9]) expect(pageAt(pageRoute(i))).toBe(i);
  expect(pageAt("/")).toBe(-1);
  expect(pageAt("/pages/2?panel=x")).toBe(1);
  expect(pageAt("/pages/0")).toBe(-1);
  expect(pageAt("/pages/2/x")).toBe(-1);
  expect(pageAt("/orders")).toBe(-1);
});

test("a branch filter reaches the number panels", () => {
  const d = generate("demo"), ctx = (f: Record<string, string[]>) => ({ d, f, range: DEFAULT_RANGE, cross: {}, t: {} as never, setCross() {}, local: {}, setLocal() {} });
  const n = (id: string, f: Record<string, string[]>) => build(id, ctx(f)).number!.value;
  const one = { br: [d.branches[0].id] };
  expect(n("branches", {})).toBeGreaterThan(1);
  expect(n("branches", one)).toBe(1);
  expect(n("products", one)).toBeLessThanOrEqual(n("products", {}));
  expect(n("stockValue", one)).toBeLessThan(n("stockValue", {}));
});
