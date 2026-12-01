import { describe, expect, it } from "vitest";
import { validateSubmission, type Submission } from "../src/review";

const good: Submission = {
  category: "cakes",
  name: { uz: "Pista torti", ru: "Фисташковый торт" },
  description: { uz: "Pista kremi bilan uch qavatli biskvit tort." },
  price: 199000,
  weight: "1.2 kg",
  photos: ["ph_abcdefghij012345"],
  composition: { ingredients: { uz: "Un, tuxum, shakar, pista, qaymoq" }, allergens: ["gluten", "eggs", "nuts", "milk"], weightG: 1200, portions: 10, per100g: { kcal: 390, protein: 6, fat: 21, carbs: 44 } },
};

describe("product submission", () => {
  it("accepts a complete submission", () => expect(validateSubmission(good)).toBeNull());
  it("requires at least one uploaded photo", () => {
    expect(validateSubmission({ ...good, photos: [] })).toBe("photo_required");
    expect(validateSubmission({ ...good, photos: ["https://example.com/x.jpg"] })).toBe("bad_photos");
    expect(validateSubmission({ ...good, photos: Array(6).fill("ph_abcdefghij012345") })).toBe("bad_photos");
  });
  it("requires a description and ingredients", () => {
    expect(validateSubmission({ ...good, description: { uz: "Tort" } })).toBe("description_required");
    expect(validateSubmission({ ...good, composition: { ...good.composition, ingredients: { uz: "" } } })).toBe("ingredients_required");
  });
  it("checks weight, portions, allergens and nutrition", () => {
    expect(validateSubmission({ ...good, composition: { ...good.composition, weightG: 0 } })).toBe("bad_weight");
    expect(validateSubmission({ ...good, composition: { ...good.composition, portions: 0 } })).toBe("bad_portions");
    expect(validateSubmission({ ...good, composition: { ...good.composition, allergens: ["peanut-butter"] } })).toBe("bad_allergens");
    expect(validateSubmission({ ...good, composition: { ...good.composition, per100g: { kcal: 5000, protein: 1, fat: 1, carbs: 1 } } })).toBe("bad_nutrition");
    expect(validateSubmission({ ...good, composition: { ...good.composition, per100g: null } })).toBeNull(); // nutrition is optional
  });
  it("still validates category and price", () => {
    expect(validateSubmission({ ...good, category: "pizza" })).toBe("bad_category");
    expect(validateSubmission({ ...good, price: -1 })).toBe("bad_price");
  });
});
