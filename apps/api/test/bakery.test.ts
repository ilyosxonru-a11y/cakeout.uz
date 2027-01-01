import { describe, expect, it } from "vitest";
import { saveSettings } from "../src/bakery";
import { mergeStock, type StockRow } from "../src/doors";
import type { Env } from "../src/env";
import { validateSubmission, type Submission } from "../src/review";

describe("stock from doors and counted stock", () => {
  const row = (over: Partial<StockRow>): StockRow => ({ point_id: "f", product_id: "p", variant: "portion", qty: 1, best_before: null, doors: 0, pack: null, ...over });
  it("keeps what was counted before bakers loaded doors", () => {
    expect(mergeStock([row({ qty: 5 })], [])).toEqual([row({ qty: 5 })]);
  });
  it("never adds the two together: one order line comes from one of them", () => {
    expect(mergeStock([row({ qty: 5 })], [row({ qty: 2, doors: 2 })])).toEqual([row({ qty: 5, doors: 2 })]);
    expect(mergeStock([row({ qty: 1 })], [row({ qty: 3, doors: 3 })])).toEqual([row({ qty: 3, doors: 3 })]);
  });
  it("sells weighed bags one size at a time, the oldest first", () => {
    expect(mergeStock([], [row({ variant: "kg", qty: 1000, doors: 2, pack: 500 }), row({ variant: "kg", qty: 300, doors: 1, pack: 300 })])).toEqual([row({ variant: "kg", qty: 1000, doors: 2, pack: 500 })]);
  });
});

describe("bakery settings", () => {
  const save = async (owner: boolean, b: Parameters<typeof saveSettings>[3]) => {
    const sent: unknown[] = [];
    const DB = { prepare: (sql: string) => ({ bind: (...v: unknown[]) => ({ run: async () => { sent.push(sql, ...v); } }) }) };
    return { error: await saveSettings({ DB } as unknown as Env, "s", owner, b), sent };
  };
  it("lets staff close for the moment, and nothing else", async () => {
    expect(await save(false, { closed: true })).toEqual({ error: null, sent: ["UPDATE suppliers SET closed = ? WHERE id = ?", 1, "s"] });
    expect((await save(false, { daysOff: [7] })).error).toBe("owner_only");
    expect((await save(false, { closed: true, cutoffHour: 18 })).sent).toEqual([]);
  });
  it("needs at least one working day and a real hour", async () => {
    expect((await save(true, { daysOff: [7, 1, 7] })).sent[1]).toBe("[1,7]");
    for (const daysOff of [[1, 2, 3, 4, 5, 6, 7], [0], [8], [1.5], "1" as unknown as number[]]) expect((await save(true, { daysOff })).error).toBe("bad_days");
    for (const cutoffHour of [5, 25, 18.5]) expect((await save(true, { cutoffHour })).error).toBe("bad_hour");
    expect((await save(true, {})).error).toBe("nothing_to_update");
  });
});

describe("changing a cake", () => {
  const cake = { category: "cakes", name: { uz: "Napoleon" }, description: { uz: "Qatlamali tort, mayin krem." }, price: 90000, composition: { ingredients: { uz: "Un, sut, tuxum" }, allergens: ["milk"], weightG: 1000, portions: 8 } };
  it("may keep the photo it already has, but not take one from elsewhere", () => {
    const old = "photo-1578985545062-69928b1d9587", p = { ...cake, photos: [old] } as Submission;
    expect(validateSubmission(p, [old])).toBeNull();
    expect(validateSubmission(p)).toBe("bad_photos");
  });
});
