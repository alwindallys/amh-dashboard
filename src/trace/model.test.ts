import { describe, expect, it } from "vitest";
import { traceSample } from "../library/port/traceabilitySample";
import { reach, shapeOf } from "./icons";
import { addDay, derive, find, indexOf, KINDS, lifeRows, onMap, parseDay, STATUSES, type Filters } from "./model";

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
    expect(derive(x, all({ day: busy, kinds: new Set(["delivered"]) })).list.every((r) => r.m.kind === "delivered")).toBe(true);
  });

  it("lists recalled movements first, then expired, and drops none", () => {
    const need = { Recalled: 0, Expired: 1, Active: 2 };
    for (const day of x.byDay.keys()) {
      const got = derive(x, all({ day })).list, at = got.map((r) => need[r.b.status]);
      expect(at).toEqual([...at].sort());
      expect(new Set(got)).toEqual(new Set(x.byDay.get(day)));
    }
  });

  it("shows a batch's whole life newest first, whatever the day", () => {
    const b = x.data.batches[0], s = derive(x, all({ bid: b.id }));
    expect(s.b).toBe(b);
    expect(s.list.length).toBe(lifeRows(b).length);
    expect(s.list[0].m.day >= s.list[s.list.length - 1].m.day).toBe(true);
  });

  it("says which branches hold recalled or expired stock, recalled first, within the filters", () => {
    const { held } = derive(x, all());
    expect(held.length).toBeGreaterThan(0);
    expect(held.every((h) => h.qty > 0 && h.b.status !== "Active")).toBe(true);
    expect(held.findIndex((h) => h.b.status === "Expired")).toBe(held.filter((h) => h.b.status === "Recalled").length);
    expect(derive(x, all({ stat: new Set(["Active"]) })).held).toEqual([]);
    expect(derive(x, all({ hub: held[0].at })).held.every((h) => h.at === held[0].at)).toBe(true);
  });

  it("moves only between branches and outlets, and finds only those places", () => {
    const rows = [...x.byDay.values()].flat();
    expect(new Set(rows.map((r) => r.m.kind))).toEqual(new Set(KINDS));
    expect(rows.every((r) => onMap(x, r.m.from) && onMap(x, r.m.to))).toBe(true);
    for (const p of x.data.places) expect(find(x, p.name).some((h) => h.open.plc === p.id)).toBe(p.kind === "branch" || p.kind === "outlet");
  });

  it("gives each outlet category its own marker, all smaller than a branch", () => {
    const shapes = new Set(x.data.places.filter((p) => onMap(x, p.id)).map(shapeOf));
    expect(shapes).toEqual(new Set(["Branch", "Hospital", "Clinic", "Retail pharmacy", "Wholesaler"]));
    for (const look of ["standard", "illustrated"] as const) for (const k of shapes) if (k !== "Branch") expect(reach(k, look)[0]).toBeLessThan(reach("Branch", look)[0]);
    expect(find(x, "Apotek Contoh Sawahan")[0].c).toBe("Retail pharmacy · Surabaya");
  });

  it("finds batches, places and documents", () => {
    const b = x.data.batches[0], doc = lifeRows(b)[0].m.doc;
    expect(find(x, b.no).some((h) => h.t === "Batches" && h.id === b.id)).toBe(true);
    expect(find(x, "surabaya").some((h) => h.t === "Places")).toBe(true);
    expect(find(x, doc).some((h) => h.t === "Documents")).toBe(true);
    expect(find(x, "")).toEqual([]);
  });
});
