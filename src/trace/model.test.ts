import { describe, expect, it } from "vitest";
import { reach } from "./buildings";
import { shapeOf } from "./icons";
import { addDay, askPath, byPlace, daySteps, hitsOf, KINDS, lanes, moved, parseDay, shownOf, shownPlaces, STATUSES, type Ask } from "./model";
import type { Batch, BatchView, Kind, Move, Place, Row } from "./types";

const place = (id: string, name: string, o: Partial<Place> = {}): Place => ({ id, name, kind: "outlet", city: "Surabaya", lat: -7, lng: 112, branch: "SBY", type: "Hospital", ...o });
const SBY = place("SBY", "Surabaya", { kind: "branch", branch: undefined, type: undefined }), MDN = place("MDN", "Medan (Katamso)", { kind: "branch", city: "Medan", branch: undefined, type: undefined });
const places = [SBY, MDN, place("O1", "RSUD A"), place("O2", "Apotek B", { type: "Retail pharmacy" }), place("C-SBY-9", "No position", { kind: "unmapped" })];
const b: Batch = { id: "b1", name: "Gauze", no: "20260121", expiry: "2030-01-31", status: "Active" };
const row = (id: string, to: string, o: Partial<Move> = {}): Row => ({ id, b, m: { day: "2026-01-05", kind: "delivered", qty: 2, from: "SBY", to, doc: id, ...o } });
const life = (rows: Row[], o: Partial<BatchView> = {}): BatchView => ({ batch: b, rows, places, own: ["SBY", "O1"], stock: [], onHand: 0, transit: 0, ways: [], moved: rows.length, openings: 0, ...o });
const all: Ask = { day: "2026-01-05", hub: null, kinds: new Set(KINDS), stat: new Set(STATUSES), plc: null, bid: null }, x = shownOf(all, life([]));

describe("trace model", () => {
  it("reads typed days and rejects invented ones", () => {
    expect(parseDay("10/11/2026")).toBe("2026-11-10");
    expect(parseDay("31/02/2026")).toBeNull();
    expect(parseDay("2026-11-10")).toBeNull();
    expect(addDay("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("asks one question for what is on the page, with only the filters that leave something out", () => {
    expect(askPath(all)).toBe("/day?day=2026-01-05");
    expect(askPath({ ...all, hub: "SBY", plc: "O1", kinds: new Set<Kind>(["delivered", "returned"]) })).toBe("/day?day=2026-01-05&branch=SBY&place=O1&kinds=delivered%2Creturned");
    expect(askPath({ ...all, hub: "SBY", bid: "b1" })).toBe("/batch/b1"); // a batch shows its whole life, whatever the filters
  });

  it("shows a batch's life newest first, without how it came in", () => {
    const s = shownOf({ ...all, bid: "b1" }, life([row("0", "SBY", { kind: "received", from: "S-Jakarta" }), row("1", "O1"), row("2", "O2")]));
    expect(s.list.map((r) => r.id)).toEqual(["2", "1"]);
    expect(s.b).toBe(b);
  });

  it("plays a day by entry time, one step per route, and movements without a time together at the end", () => {
    const { ix, steps } = daySteps(x, [row("late", "O1", { time: "14:05" }), row("none", "O1"), row("one", "O1", { time: "09:30" }), row("other", "O2", { time: "09:30" }), row("two", "O1", { time: "09:30" }), row("none2", "O2"), row("off the map", "C-SBY-9", { time: "10:00" })]);
    expect(steps.map((s) => [s.row?.id, s.qty, s.time])).toEqual([["one", 4, "09:30"], ["other", 2, "09:30"], ["late", 2, "14:05"], [undefined, undefined, undefined]]);
    expect(Object.fromEntries(ix)).toEqual({ one: 0, two: 0, other: 1, "off the map": 2, late: 2, none: 3, none2: 3 });
  });

  it("gives each outlet category its own marker, smaller than a branch", () => {
    expect(places.slice(0, 4).map(shapeOf)).toEqual(["Branch", "Branch", "Hospital", "Retail pharmacy"]);
    expect(reach("Hospital")[0]).toBeLessThan(reach("Branch")[0]);
  });

  it("puts only places with a shown movement on the map, and an opened place or batch's own", () => {
    expect(shownPlaces(x, [row("1", "O1"), row("2", "C-SBY-9")], [], null)).toEqual(new Set(["SBY", "O1"]));
    expect(shownPlaces(x, [], [], "O2")).toEqual(new Set(["O2"]));
    expect(shownPlaces(x, [], ["MDN"], null)).toEqual(new Set(["MDN"]));
  });

  it("does not count what was already in stock as a movement", () => {
    const had = row("0", "SBY", { kind: "opening", from: "", day: "2022-01-01" });
    expect(moved({ rows: [had], moved: 0, openings: 2 })).toBe("In stock at 2 places on 1 Jan 2022");
    expect(moved({ rows: [had, row("1", "O1")], moved: 1, openings: 1 })).toBe("1 movement");
    expect(moved({ rows: [], moved: 0, openings: 0 })).toBe("No movements");
  });

  it("names the warehouse or branch of stock", () => {
    expect(byPlace(x, [{ at: "MDN", qty: 1200 }, { at: "SBY", qty: 5 }, { at: "O1", qty: 0 }])).toBe("Medan (Katamso) 1,200 · Surabaya 5");
  });

  it("says what each find result opens", () => {
    const hits = hitsOf({ batches: [b], places: [places[3]], documents: [{ id: "7", doc: "SJ/1", day: "2026-01-05", b }] });
    expect(hits.map((h) => [h.t, h.a, h.c, h.open])).toEqual([["Batches", "Gauze", "20260121 · Active", { bid: "b1" }], ["Places", "Apotek B", "Retail pharmacy · Surabaya", { plc: "O2" }], ["Documents", "SJ/1", "5 Jan 2026 · Gauze", { bid: "b1", mid: "7", day: "2026-01-05" }]]);
  });

  it("draws movements of one kind between the same places as one line, and a replay one by one", () => {
    const r = row("1", "O1"), two = [r, { ...r, id: "again" }], l = lanes(two);
    expect(l.map((l) => [l.m.qty, l.ids.size])).toEqual([[4, 2]]);
    expect(lanes(two, true).length).toBe(2);
    expect(r.m.qty).toBe(2); // the movement itself is left as it was
  });
});
