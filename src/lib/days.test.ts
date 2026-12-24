import { describe, expect, it } from "vitest";
import { addDay, parseDay, typeDay } from "./days";

describe("days", () => {
  it("reads typed days and rejects invented ones", () => {
    expect(parseDay("10/11/2026")).toBe("2026-11-10");
    expect(parseDay("31/02/2026")).toBeNull();
    expect(parseDay("2026-11-10")).toBeNull();
    expect(addDay("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("puts a typed day right as it is typed", () => {
    const type = (s: string) => typeDay(s, "2022-01-01", "2026-12-23").text;
    expect(["3", "31", "310", "3102", "31/04", "2902", "29022024", "29/02/2023", "0000", "99", "9999", "23/12/202", "15/12/2026", ""].map(type)).toEqual(["3", "31", "31/0", "28/02", "30/04", "29/02", "29/02/2024", "28/02/2023", "01/01", "31", "31/12", "23/12/202", "15/12/2026", ""]);
    expect([typeDay("99/99/9999", "2022-01-01", "2026-12-23"), typeDay("05/05/0021", "2022-01-01", "2026-12-23")]).toEqual([{ text: "23/12/2026", out: true }, { text: "01/01/2022", out: true }]);
  });
});
