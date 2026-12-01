import { describe, expect, it } from "vitest";
import { refundDeltas } from "../src/refunds";
import { splitPart } from "../src/money";

const fees = { platformBp: 100, pointOwnerBp: 100 };

describe("refund ledger", () => {
  it("full refund exactly cancels the sale rows", () => {
    const s = splitPart(165_000, fees);
    expect(refundDeltas(165_000, 0, fees, false)).toEqual({ platform: -s.platform, pointOwner: -s.pointOwner, supplier: -s.supplier });
  });
  it("partial refunds add up to the full one, whatever the rounding", () => {
    const a = refundDeltas(100_001, 33_333, fees, false);
    const b = refundDeltas(33_333, 0, fees, false);
    const full = refundDeltas(100_001, 0, fees, false);
    expect(a.platform + b.platform).toBe(full.platform);
    expect(a.supplier + b.supplier).toBe(full.supplier);
    expect(a.platform + a.pointOwner + a.supplier).toBe(-(100_001 - 33_333));
  });
  it("rent contract: the fridge share comes back from CakeOut", () => {
    expect(refundDeltas(50_000, 0, fees, true)).toEqual({ platform: -1000, pointOwner: 0, supplier: -49_000 });
  });
});
