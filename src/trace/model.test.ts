import { describe, expect, it } from "vitest";
import { onHand, traceSample } from "../library/port/traceabilitySample";
import { reach } from "./buildings";
import { shapeOf } from "./icons";
import { addDay, byPlace, daySteps, derive, find, indexOf, journey, KINDS, lanes, lifeRows, moved, onMap, parseDay, placesOf, shownPlaces, STATUSES, type Filters } from "./model";

const x = indexOf(traceSample());
const all = (o: Partial<Filters> = {}): Filters => ({ day: x.last, hub: null, kinds: new Set(KINDS), stat: new Set(STATUSES), plc: null, bid: null, ...o });

describe("trace model", () => {
  it("reads typed days and rejects invented ones", () => {
    expect(parseDay("10/11/2026")).toBe("2026-11-10");
    expect(parseDay("31/02/2026")).toBeNull();
    expect(parseDay("2026-11-10")).toBeNull();
    expect(addDay("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("starts a lifetime with how the batch came in, which the days and the map leave out", () => {
    for (const b of x.data.batches) expect(journey(b)[0].m.kind).toBe("received");
    expect([...x.byDay.values()].flat().some((r) => r.m.kind === "received")).toBe(false);
  });

  it("lists a day's movements, and the counts add up to the list", () => {
    const busy = [...x.byDay.keys()].sort().reverse().find((d) => (x.byDay.get(d)?.length ?? 0) > 3)!;
    const s = derive(x, all({ day: busy }));
    expect(s.list.length).toBe(x.byDay.get(busy)!.length);
    expect(Object.values(s.counts).reduce((a, c) => a + c, 0)).toBe(s.list.length);
    expect(derive(x, all({ day: busy, kinds: new Set(["delivered"]) })).list.every((r) => r.m.kind === "delivered")).toBe(true);
  });

  it("lists recalled movements first, and drops none", () => {
    const need = { Recalled: 0, Expiring: 1, Expired: 1, Active: 1 };
    for (const day of x.byDay.keys()) {
      const got = derive(x, all({ day })).list, at = got.map((r) => need[r.b.status]);
      expect(at).toEqual([...at].sort());
      expect(new Set(got)).toEqual(new Set(x.byDay.get(day)));
    }
  });

  it("lists a day in the order it was typed in, movements without a time last", () => {
    const [b] = x.data.batches, move = (doc: string, time?: string) => ({ day: "2026-01-05", time, kind: "delivered" as const, qty: 1, from: b.moves[0].to, to: "x", doc });
    const one = indexOf({ ...x.data, batches: [{ ...b, moves: [move("1"), move("2", "14:05"), move("3", "09:30")] }] });
    expect(derive(one, all({ day: "2026-01-05" })).list.map((r) => r.m.doc)).toEqual(["3", "2", "1"]);
  });

  it("plays a day by entry time, one step per route, and movements without a time together at the end", () => {
    const [b] = x.data.batches, [p, q, r] = x.data.places.filter((p) => onMap(x, p.id)).map((p) => p.id), row = (id: string, to: string, time?: string) => ({ id, b, m: { day: "2026-01-05", time, kind: "delivered" as const, qty: 2, from: p, to, doc: id } });
    const { ix, steps } = daySteps(x, [row("late", q, "14:05"), row("none", q), row("one", q, "09:30"), row("other", r, "09:30"), row("two", q, "09:30"), row("none2", r), row("off the map", "nowhere", "10:00")]);
    expect(steps.map((s) => [s.row?.id, s.qty, s.time])).toEqual([["one", 4, "09:30"], ["other", 2, "09:30"], ["late", 2, "14:05"], [undefined, undefined, undefined]]);
    expect(Object.fromEntries(ix)).toEqual({ one: 0, two: 0, other: 1, "off the map": 2, late: 2, none: 3, none2: 3 });
  });

  it("shows a batch's whole life newest first, whatever the day", () => {
    const b = x.data.batches[0], s = derive(x, all({ bid: b.id }));
    expect(s.b).toBe(b);
    expect(s.list.length).toBe(lifeRows(b).length);
    expect(s.list[0].m.day >= s.list[s.list.length - 1].m.day).toBe(true);
  });

  it("says which branches hold recalled, expiring or expired stock, in that order and the soonest first, within the filters", () => {
    const { held } = derive(x, all());
    expect(held.length).toBeGreaterThan(0);
    expect(held.every((h) => h.qty > 0 && h.b.status !== "Active")).toBe(true);
    const at = held.map((h) => ["Recalled", "Expiring", "Expired"].indexOf(h.b.status) + h.b.expiry!);
    expect(new Set(at.map((a) => a[0])).size).toBe(3);
    expect(at).toEqual([...at].sort());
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
    for (const k of shapes) if (k !== "Branch") expect(reach(k)[0]).toBeLessThan(reach("Branch")[0]);
    expect(find(x, "Apotek Contoh Sawahan")[0].c).toBe("Retail pharmacy · Surabaya");
  });

  it("ties a batch only to the places it moved between or has stock at", () => {
    for (const b of x.data.batches) {
      const own = placesOf(x, b), ends = journey(b).flatMap((r) => [r.m.from, r.m.to]).filter((i) => onMap(x, i));
      expect([...ends, ...Object.keys(b.recorded).filter((i) => b.recorded[i] > 0 && onMap(x, i))].every((i) => own.has(i))).toBe(true);
      for (const i of own) expect(ends.includes(i) || (onHand(b)[i] ?? 0) > 0 || (b.recorded[i] ?? 0) > 0).toBe(true);
    }
    const still = { ...x.data.batches[0], moves: [], recorded: { [x.data.places.find((p) => p.kind === "branch")!.id]: 5 } }; // never moved, only on record
    expect(placesOf(x, still).size).toBe(1);
  });

  it("puts only places with a shown movement on the map, however many outlets there are", () => {
    const { list } = derive(x, all()), ends = new Set(list.flatMap((r) => [r.m.from, r.m.to])), other = x.data.places.find((p) => p.kind === "outlet" && !ends.has(p.id))!;
    expect(shownPlaces(x, list, null, null)).toEqual(ends);
    expect(shownPlaces(x, [], null, null).size).toBe(0);
    expect(shownPlaces(x, [], null, other.id)).toEqual(new Set([other.id])); // an opened place always shows
  });

  it("does not count what was already in stock as a movement", () => {
    const [b] = x.data.batches, [m] = b.moves, had = { ...m, kind: "opening" as const, day: "2022-01-01", from: "" };
    expect(moved({ ...b, moves: [had, had, { ...had, to: "other" }] })).toBe("In stock at 2 places on 1 Jan 2022");
    expect(moved({ ...b, moves: [had, m] })).toBe("1 movement");
    expect(moved({ ...b, moves: [] })).toBe("No movements");
  });

  it("names the warehouse or branch of stock, the most first", () => {
    const [p, q, r] = x.data.places.filter((p) => p.kind === "branch");
    expect(byPlace(x, { [p.id]: 5, [q.id]: 0, [r.id]: 1200 })).toBe(`${r.name} 1,200 · ${p.name} 5`);
  });

  it("finds batches, places and documents", () => {
    const b = x.data.batches[0], doc = lifeRows(b)[0].m.doc;
    expect(find(x, b.no).some((h) => h.t === "Batches" && h.id === b.id)).toBe(true);
    expect(find(x, "surabaya").some((h) => h.t === "Places")).toBe(true);
    expect(find(x, doc).some((h) => h.t === "Documents")).toBe(true);
    expect(find(x, "")).toEqual([]);
  });

  it("draws movements of one kind between the same places as one line, and a replay one by one", () => {
    const [r] = x.byDay.values().next().value!, two = [r, { ...r, id: "again" }], l = lanes(two);
    expect(l.map((l) => [l.m.qty, l.ids.size])).toEqual([[2 * r.m.qty, 2]]);
    expect(lanes(two, true).length).toBe(2);
    expect(r.m.qty * 2).toBe(l[0].m.qty); // the movement itself is left as it was
  });
});
