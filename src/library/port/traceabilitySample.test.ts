import { describe, expect, it } from "vitest";
import { LAST_DAY, onHand, reconciles, traceSample } from "./traceabilitySample";

const d = traceSample();

describe("traceability sample", () => {
  it("is deterministic", () => expect(traceSample()).toEqual(d));

  it("has the sizes the design needs", () => {
    expect(d.places.filter((p) => p.kind === "branch").length).toBeGreaterThanOrEqual(5);
    expect(d.products.length).toBeGreaterThanOrEqual(20);
    const per = d.batches.filter((b) => b.product === "P0").length;
    expect(per).toBeGreaterThanOrEqual(15);
    expect(d.places.filter((p) => p.branch === "BR-SBY").length).toBeGreaterThan(6); // enough for "top five plus other"
  });

  it("never moves a non-positive quantity or an unknown place", () => {
    const ids = new Set(d.places.map((p) => p.id));
    for (const m of d.batches.flatMap((b) => b.moves)) {
      expect(m.qty).toBeGreaterThan(0);
      expect(ids.has(m.from) && ids.has(m.to)).toBe(true);
    }
  });

  it("never spends stock at a branch before it is there", () => {
    for (const b of [...d.batches, ...traceSample("many").batches]) {
      const events = b.moves.flatMap((m): [string, string, number][] =>
        m.kind === "received" || m.kind === "returned" ? [[m.day, m.to, m.qty]] : [[m.day, m.from, -m.qty], ...(m.arrived ? [[m.arrived, m.to, m.qty] as [string, string, number]] : [])]);
      const at: Record<string, number> = {};
      // same-day arrivals count before same-day departures
      for (const [, id, q] of events.sort((x, y) => x[0].localeCompare(y[0]) || y[2] - x[2])) expect((at[id] = (at[id] ?? 0) + q)).toBeGreaterThanOrEqual(0);
      expect(at).toEqual(onHand(b));
    }
  });

  it("sends transfers that arrive later, never on a Sunday, or are still in transit", () => {
    const sent = d.batches.flatMap((b) => b.moves).filter((m) => m.kind === "transferred");
    for (const m of sent) if (m.arrived) expect(m.arrived > m.day && new Date(m.arrived).getUTCDay() !== 0).toBe(true);
    expect(sent.some((m) => m.arrived)).toBe(true);
    expect(d.batches.some((b) => b.status === "Recalled" && b.moves.some((m) => m.kind === "transferred" && !m.arrived))).toBe(true);
  });

  it("has a busy day in many mode: close to 30 products moving at one branch", () => {
    const many = traceSample("many"), moved: Record<string, Set<string>> = {};
    for (const b of many.batches) for (const m of b.moves) for (const [day, id] of [[m.day, m.from], [m.day, m.to], [m.arrived, m.to]])
      if (day === LAST_DAY && id!.startsWith("BR-")) (moved[id!] ??= new Set()).add(b.product);
    const busiest = Math.max(...Object.values(moved).map((s) => s.size));
    expect(busiest).toBeGreaterThanOrEqual(20);
    expect(busiest).toBeLessThanOrEqual(35);
  });

  it("reconciles every batch except the one planted mismatch", () => {
    expect(d.batches.filter((b) => !reconciles(b)).length).toBe(1);
  });

  it("covers the edge cases: quiet day, busy last day, recalled and expired batches", () => {
    const days = new Set(d.batches.flatMap((b) => b.moves.map((m) => m.day)));
    expect(days.has(LAST_DAY)).toBe(true);
    expect(days.has("2026-11-08")).toBe(false); // a Sunday
    const on = d.batches.flatMap((b) => b.moves).filter((m) => m.day === LAST_DAY);
    expect(on.length).toBeGreaterThan(5);
    expect(d.batches.some((b) => b.status === "Recalled" && b.moves.some((m) => m.day === LAST_DAY && m.kind === "disposed"))).toBe(true);
    expect(d.batches.some((b) => b.status === "Expired")).toBe(true);
    expect(d.batches.some((b) => b.moves.some((m) => m.kind === "returned"))).toBe(true);
  });

  it("handles the other modes", () => {
    expect(traceSample("empty").batches).toEqual([]);
    const one = traceSample("one");
    expect(one.batches).toHaveLength(1);
    expect(reconciles(one.batches[0])).toBe(true);
    expect(traceSample("many").batches.length).toBeGreaterThan(d.batches.length);
    expect(traceSample("worst").places[0].name.length).toBeGreaterThan(10);
  });
});
