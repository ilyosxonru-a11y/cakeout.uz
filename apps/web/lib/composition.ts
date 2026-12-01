// Ingredients, allergens and nutrition per product. Demo values; in Phase 1 each
// supplier fills these in their panel and the API serves them with the product.
import type { L10n, Lang } from "./data";

export type Allergen = "gluten" | "milk" | "eggs" | "nuts" | "sesame";

/** Nutrition per 100 g. */
export type Nutrition = { kcal: number; protein: number; fat: number; carbs: number };

export type Composition = {
  ingredients: L10n;
  allergens: Allergen[];
  per100g?: Nutrition | null; // optional: partners may leave nutrition empty
  weightG: number; // whole product
  portions: number; // how many portions the whole product makes
};

export const compositions: Record<string, Composition> = {
  napoleon: {
    ingredients: {
      uz: "Bug'doy uni, sariyog', sut, shakar, tuxum, vanil, tuz",
      ru: "Пшеничная мука, сливочное масло, молоко, сахар, яйца, ваниль, соль",
      en: "Wheat flour, butter, milk, sugar, eggs, vanilla, salt",
    },
    allergens: ["gluten", "milk", "eggs"],
    per100g: { kcal: 390, protein: 5, fat: 22, carbs: 43 },
    weightG: 1200,
    portions: 12,
  },
  medovik: {
    ingredients: {
      uz: "Bug'doy uni, asal, smetana, shakar, sariyog', tuxum, soda",
      ru: "Пшеничная мука, мёд, сметана, сахар, сливочное масло, яйца, сода",
      en: "Wheat flour, honey, sour cream, sugar, butter, eggs, baking soda",
    },
    allergens: ["gluten", "milk", "eggs"],
    per100g: { kcal: 382, protein: 5, fat: 18, carbs: 50 },
    weightG: 1000,
    portions: 10,
  },
  "red-velvet": {
    ingredients: {
      uz: "Bug'doy uni, shakar, krem-pishloq, qaymoq, kefir, tuxum, kakao, sariyog', oziq-ovqat bo'yog'i",
      ru: "Пшеничная мука, сахар, крем-сыр, сливки, кефир, яйца, какао, сливочное масло, пищевой краситель",
      en: "Wheat flour, sugar, cream cheese, cream, kefir, eggs, cocoa, butter, food coloring",
    },
    allergens: ["gluten", "milk", "eggs"],
    per100g: { kcal: 373, protein: 4.5, fat: 19, carbs: 46 },
    weightG: 1300,
    portions: 12,
  },
  tiramisu: {
    ingredients: {
      uz: "Maskarpone, savoyardi pechenyesi, qahva, tuxum, shakar, qaymoq, kakao",
      ru: "Маскарпоне, печенье савоярди, кофе, яйца, сахар, сливки, какао",
      en: "Mascarpone, savoiardi biscuits, coffee, eggs, sugar, cream, cocoa",
    },
    allergens: ["gluten", "milk", "eggs"],
    per100g: { kcal: 300, protein: 6, fat: 20, carbs: 24 },
    weightG: 180,
    portions: 1,
  },
  cheesecake: {
    ingredients: {
      uz: "Krem-pishloq, qaymoq, shakar, tuxum, bug'doy uni, vanil",
      ru: "Крем-сыр, сливки, сахар, яйца, пшеничная мука, ваниль",
      en: "Cream cheese, cream, sugar, eggs, wheat flour, vanilla",
    },
    allergens: ["gluten", "milk", "eggs"],
    per100g: { kcal: 324, protein: 7, fat: 24, carbs: 20 },
    weightG: 150,
    portions: 1,
  },
  "choco-cookie": {
    ingredients: {
      uz: "Bug'doy uni, Belgiya shokoladi, sariyog', jigarrang shakar, tuxum, soda, tuz",
      ru: "Пшеничная мука, бельгийский шоколад, сливочное масло, коричневый сахар, яйца, сода, соль",
      en: "Wheat flour, Belgian chocolate, butter, brown sugar, eggs, baking soda, salt",
    },
    allergens: ["gluten", "milk", "eggs"],
    per100g: { kcal: 480, protein: 6, fat: 24, carbs: 60 },
    weightG: 360,
    portions: 6,
  },
  "oat-cookie": {
    ingredients: {
      uz: "Suli yormasi, bug'doy uni, sariyog', shakar, mayiz, tuxum, dolchin",
      ru: "Овсяные хлопья, пшеничная мука, сливочное масло, сахар, изюм, яйца, корица",
      en: "Rolled oats, wheat flour, butter, sugar, raisins, eggs, cinnamon",
    },
    allergens: ["gluten", "milk", "eggs"],
    per100g: { kcal: 434, protein: 6.5, fat: 16, carbs: 66 },
    weightG: 330,
    portions: 6,
  },
  macarons: {
    ingredients: {
      uz: "Bodom uni, shakar kukuni, tuxum oqi, sariyog', qaymoq, tabiiy bo'yoqlar",
      ru: "Миндальная мука, сахарная пудра, яичный белок, сливочное масло, сливки, натуральные красители",
      en: "Almond flour, powdered sugar, egg whites, butter, cream, natural colorings",
    },
    allergens: ["nuts", "milk", "eggs"],
    per100g: { kcal: 413, protein: 7, fat: 17, carbs: 58 },
    weightG: 180,
    portions: 12,
  },
  pashmak: {
    ingredients: {
      uz: "Shakar, bug'doy uni, sariyog', limon kislotasi",
      ru: "Сахар, пшеничная мука, сливочное масло, лимонная кислота",
      en: "Sugar, wheat flour, butter, citric acid",
    },
    allergens: ["gluten", "milk"],
    per100g: { kcal: 401, protein: 1, fat: 5, carbs: 88 },
    weightG: 300,
    portions: 10,
  },
  halva: {
    ingredients: {
      uz: "Kunjut pastasi, shakar, yong'oq, sovun ildizi ekstrakti",
      ru: "Кунжутная паста, сахар, грецкий орех, экстракт мыльного корня",
      en: "Sesame paste, sugar, walnuts, soapwort root extract",
    },
    allergens: ["sesame", "nuts"],
    per100g: { kcal: 526, protein: 12, fat: 30, carbs: 52 },
    weightG: 500,
    portions: 10,
  },
  "honey-cake-smk": {
    ingredients: {
      uz: "Bug'doy uni, yong'oq, karamel, sariyog', shakar, tuxum, qaymoq, asal",
      ru: "Пшеничная мука, грецкий орех, карамель, сливочное масло, сахар, яйца, сливки, мёд",
      en: "Wheat flour, walnuts, caramel, butter, sugar, eggs, cream, honey",
    },
    allergens: ["gluten", "nuts", "milk", "eggs"],
    per100g: { kcal: 410, protein: 6, fat: 22, carbs: 47 },
    weightG: 2000,
    portions: 20,
  },
  eclairs: {
    ingredients: {
      uz: "Bug'doy uni, tuxum, sariyog', sut, shakar, shokolad, vanil",
      ru: "Пшеничная мука, яйца, сливочное масло, молоко, сахар, шоколад, ваниль",
      en: "Wheat flour, eggs, butter, milk, sugar, chocolate, vanilla",
    },
    allergens: ["gluten", "milk", "eggs"],
    per100g: { kcal: 328, protein: 5.5, fat: 18, carbs: 36 },
    weightG: 280,
    portions: 4,
  },
};

export type Basis = "100g" | "portion" | "whole";

export const portionWeight = (c: Composition) => Math.round(c.weightG / c.portions);

export function gramsFor(c: Composition, basis: Basis): number {
  return basis === "100g" ? 100 : basis === "portion" ? portionWeight(c) : c.weightG;
}

/** Nutrition scaled to the chosen basis. Calories rounded to whole, macros to 0.1 g. */
export function nutritionFor(c: Composition, basis: Basis): Nutrition | null {
  if (!c.per100g) return null;
  const k = gramsFor(c, basis) / 100;
  const r1 = (n: number) => Math.round(n * k * 10) / 10;
  return { kcal: Math.round(c.per100g.kcal * k), protein: r1(c.per100g.protein), fat: r1(c.per100g.fat), carbs: r1(c.per100g.carbs) };
}

export const gramUnit = (lang: Lang) => (lang === "ru" || lang === "cy" ? "г" : "g");

export const formatGrams = (g: number, lang: Lang) => {
  const [kg, gr] = lang === "ru" || lang === "cy" ? ["кг", "г"] : ["kg", "g"];
  return g >= 1000 ? `${g / 1000} ${kg}` : `${g} ${gr}`;
};
