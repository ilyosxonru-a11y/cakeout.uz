import { describe, expect, it } from "vitest";
import { lastMonths, monthsBetween, tashkentMonth } from "../src/owners";

describe("months", () => {
  it("uses Tashkent's month (UTC+5)", () => {
    expect(tashkentMonth(Date.parse("2026-11-30T20:00:00Z"))).toBe("2026-12"); // already Dec 1 in Tashkent
    expect(tashkentMonth(Date.parse("2026-11-30T18:00:00Z"))).toBe("2026-11");
    expect(tashkentMonth(Date.parse("2026-12-15T00:00:00Z"), -1)).toBe("2026-11");
  });
  it("lists months across a year boundary", () => {
    expect(monthsBetween("2026-11", "2027-02")).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(monthsBetween("2026-12", "2026-12")).toEqual(["2026-12"]);
    expect(monthsBetween("2027-01", "2026-12")).toEqual([]);
  });
  it("last 12 months end with the current month", () => {
    const m = lastMonths(12, Date.parse("2026-12-15T00:00:00Z"));
    expect(m.length).toBe(12);
    expect(m[0]).toBe("2026-01");
    expect(m[11]).toBe("2026-12");
  });
});
