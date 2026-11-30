import { describe, expect, it } from "vitest";
import { cleanPayout, maskPayout, splitPart, validFees } from "../src/money";

describe("splitPart", () => {
  it("1% platform, 1% refrigerator owner, rest to supplier", () => {
    expect(splitPart(255_000, { platformBp: 100, pointOwnerBp: 100 })).toEqual({ platform: 2550, pointOwner: 2550, supplier: 249_900 });
  });
  it("parts always add up to the subtotal, even with rounding", () => {
    for (const total of [1, 7, 99, 12_345, 189_999, 3_333_333]) {
      for (const [a, b] of [[100, 100], [125, 75], [333, 17], [0, 0]]) {
        const s = splitPart(total, { platformBp: a, pointOwnerBp: b });
        expect(s.platform + s.pointOwner + s.supplier).toBe(total);
      }
    }
  });
  it("supports changed rates (e.g. 2.5% + 0.5%)", () => {
    expect(splitPart(200_000, { platformBp: 250, pointOwnerBp: 50 })).toEqual({ platform: 5000, pointOwner: 1000, supplier: 194_000 });
  });
});

describe("validFees", () => {
  it("accepts sane values and rejects negatives, fractions and >50% total", () => {
    expect(validFees({ platformBp: 100, pointOwnerBp: 100 })).toBeNull();
    expect(validFees({ platformBp: -1, pointOwnerBp: 100 })).toBe("bad_fee");
    expect(validFees({ platformBp: 1.5, pointOwnerBp: 100 })).toBe("bad_fee");
    expect(validFees({ platformBp: 4000, pointOwnerBp: 1500 })).toBe("fees_too_high");
  });
});

describe("payout accounts", () => {
  it("validates and normalises a bank account", () => {
    expect(cleanPayout("bank", { holder: "Madina Patisserie MChJ", account: "2020 8000 1234 5678 9012", mfo: "00014", inn: "305 123 456" }))
      .toEqual({ method: "bank", details: { holder: "Madina Patisserie MChJ", account: "20208000123456789012", mfo: "00014", inn: "305123456" } });
  });
  it("rejects malformed bank details", () => {
    expect(cleanPayout("bank", { holder: "Ali", account: "123", mfo: "00014", inn: "305123456" })).toEqual({ error: "bad_account" });
    expect(cleanPayout("bank", { holder: "Ali", account: "20208000123456789012", mfo: "14", inn: "305123456" })).toEqual({ error: "bad_mfo" });
    expect(cleanPayout("bank", { holder: "Ali", account: "20208000123456789012", mfo: "00014", inn: "1" })).toEqual({ error: "bad_inn" });
    expect(cleanPayout("bank", { holder: "A" })).toEqual({ error: "holder_required" });
  });
  it("validates a Click/Payme wallet phone", () => {
    expect(cleanPayout("click", { holder: "Ali Valiyev", phone: "+998 90 123 45 67" })).toEqual({ method: "click", details: { holder: "Ali Valiyev", phone: "+998901234567" } });
    expect(cleanPayout("payme", { holder: "Ali Valiyev", phone: "90 123 45 67" })).toEqual({ error: "bad_phone" });
    expect(cleanPayout("card", { holder: "Ali Valiyev" })).toEqual({ error: "bad_method" });
  });
  it("masks numbers when shown back", () => {
    expect(maskPayout("bank", JSON.stringify({ holder: "X MChJ", account: "20208000123456789012", mfo: "00014", inn: "305123456" })))
      .toEqual({ method: "bank", holder: "X MChJ", account: "•••• 9012", mfo: "00014" });
    expect(maskPayout("click", JSON.stringify({ holder: "Ali", phone: "+998901234567" }))).toEqual({ method: "click", holder: "Ali", phone: "•••• 4567" });
    expect(maskPayout(null, null)).toBeNull();
  });
});
