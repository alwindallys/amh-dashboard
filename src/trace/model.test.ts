import { describe, expect, it } from "vitest";
import { traceSample } from "../library/port/traceabilitySample";
import { addDay, derive, find, indexOf, KINDS, parseDay, STATUSES, type Filters } from "./model";

const x = indexOf(traceSample());
const all = (o: Partial<Filters> = {}): Filters => ({ day: x.last, hub: null, kinds: new Set(KINDS), stat: new Set(STATUSES), plc: null, bid: null, ...o });

describe("trace model", () => {
  it("reads typed days and rejects invented ones", () => {
    expect(parseDay("10/11/2026")).toBe("2026-11-10");
    expect(parseDay("31/02/2026")).toBeNull();
    expect(parseDay("2026-11-10")).toBeNull();
    expect(addDay("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("lists a day's movements, and the counts add up to the list", () => {
    const busy = [...x.byDay.keys()].sort().reverse().find((d) => (x.byDay.get(d)?.length ?? 0) > 3)!;
    const s = derive(x, all({ day: busy }));
    expect(s.list.length).toBe(x.byDay.get(busy)!.length);
    expect(Object.values(s.counts).reduce((a, c) => a + c, 0)).toBe(s.list.length);
    expect(derive(x, all({ day: busy, kinds: new Set(["received"]) })).list.every((r) => r.m.kind === "received")).toBe(true);
  });

  it("shows a batch's whole life newest first, whatever the day", () => {
    const b = x.data.batches[0], s = derive(x, all({ bid: b.id }));
    expect(s.b).toBe(b);
    expect(s.list.length).toBe(b.moves.length);
    expect(s.list[0].m.day >= s.list[s.list.length - 1].m.day).toBe(true);
  });

  it("finds batches, places and documents", () => {
    const b = x.data.batches[0], doc = b.moves[0].doc;
    expect(find(x, b.no).some((h) => h.t === "Batches" && h.id === b.id)).toBe(true);
    expect(find(x, "surabaya").some((h) => h.t === "Places")).toBe(true);
    expect(find(x, doc).some((h) => h.t === "Documents")).toBe(true);
    expect(find(x, "")).toEqual([]);
  });
});
