import { describe, expect, it } from "vitest";
import { bookableDay, nextDays, tashkentDay } from "../src/bookings";

// 2026-12-01 20:30 UTC = 2026-12-02 01:30 in Tashkent (UTC+5)
const NOW = Date.parse("2026-12-01T20:30:00Z");

describe("bookings dates", () => {
  it("uses Tashkent's date, not UTC", () => {
    expect(tashkentDay(NOW)).toBe("2026-12-02");
    expect(tashkentDay(NOW, 1)).toBe("2026-12-03");
  });
  it("books from tomorrow up to 30 days ahead", () => {
    expect(bookableDay("2026-12-02", NOW)).toBe(false); // today
    expect(bookableDay("2026-12-03", NOW)).toBe(true);  // tomorrow
    expect(bookableDay("2027-01-01", NOW)).toBe(true);  // +30
    expect(bookableDay("2027-01-02", NOW)).toBe(false); // +31
  });
  it("rejects malformed or impossible dates", () => {
    expect(bookableDay("2026-12-3", NOW)).toBe(false);
    expect(bookableDay("2027-02-30", NOW)).toBe(false);
    expect(bookableDay("tomorrow", NOW)).toBe(false);
  });
  it("lists the next bookable days", () => {
    expect(nextDays(3, NOW)).toEqual(["2026-12-03", "2026-12-04", "2026-12-05"]);
  });
});
