// A cake on its way to the menu: the form's values, and what the server wants to know. No React here.
import type { ApiProduct } from "@/lib/api";
import type { Allergen } from "@/lib/composition";
import { fmtWeight } from "@/lib/sale";
import { TEXTS } from "./texts";

/** Everything is text, exactly as typed. `also` = the rest of the ingredients; the chips name the main ones. */
export type Draft = {
  photos: string[]; category: string; uz: string; ru: string; en: string; price: string; weight: string; contains: Allergen[]; also: string; alsoRu: string; about: string; aboutRu: string;
  limit: number; toOrder: boolean; whole: boolean; slices: boolean; slicePrice: string; portions: string; byKg: boolean; kgPrice: string; shelf: string; kcal: string; protein: string; fat: string; carbs: string;
};
export const EMPTY: Draft = {
  photos: [], category: "cakes", uz: "", ru: "", en: "", price: "", weight: "", contains: [], also: "", alsoRu: "", about: "", aboutRu: "",
  limit: 0, toOrder: true, whole: true, slices: false, slicePrice: "", portions: "", byKg: false, kgPrice: "", shelf: "48", kcal: "", protein: "", fat: "", carbs: "",
};
export const PARTS: { id: Allergen; text: "flour" | "milk" | "eggs" | "nuts" | "sesame" }[] = [
  { id: "gluten", text: "flour" }, { id: "milk", text: "milk" }, { id: "eggs", text: "eggs" }, { id: "nuts", text: "nuts" }, { id: "sesame", text: "sesame" },
];

export const num = (s: string) => Number(s.replace(",", ".").replace(/[^\d.]/g, "")) || 0;
const whole = (s: string) => Number(s.replace(/\D/g, "")) || 0;
/** "1,3 kg", "1.3" → 1300; "150 g", "150" → 150. Without a unit, small numbers are kilograms. */
export const grams = (s: string) => { const n = num(s), g = /\d\s*(g|г|gr|гр)\b|\d\s*(г|гр)\s*$/i.test(s) && !/kg|кг/i.test(s); return Math.round(g || (n > 20 && !/kg|кг/i.test(s)) ? n : n * 1000); };

export function draftOf(p: ApiProduct): Draft {
  const c = p.composition, s = (v: number | null | undefined) => (v ? String(v) : "");
  return {
    photos: p.photos?.length ? p.photos : p.photo ? [p.photo] : [], category: p.category, uz: p.name.uz ?? "", ru: p.name.ru ?? "", en: p.name.en ?? "", price: s(p.price), weight: c?.weightG ? fmtWeight(c.weightG, "uz") : p.weight,
    contains: c?.allergens ?? [], also: c?.ingredients?.uz ?? "", alsoRu: c?.ingredients?.ru ?? "", about: p.description?.uz ?? "", aboutRu: p.description?.ru ?? "",
    limit: p.daily_limit ?? 0, toOrder: !!p.preorder, whole: p.sell_whole !== false && p.sell_whole !== 0, slices: !!p.sell_portion, slicePrice: s(p.portion_price), portions: s(c?.portions), byKg: !!p.sell_kg, kgPrice: s(p.kg_price), shelf: String(p.shelf_hours ?? 48),
    kcal: s(c?.per100g?.kcal), protein: s(c?.per100g?.protein), fat: s(c?.per100g?.fat), carbs: s(c?.per100g?.carbs),
  };
}

/** "Un, sut, shokolad": the chips that the baker hasn't written out, then the written part. */
const ingredients = (d: Draft, lang: "uz" | "ru") => {
  const text = (lang === "uz" ? d.also : d.alsoRu).trim();
  const words = PARTS.filter((p) => d.contains.includes(p.id)).map((p) => TEXTS[p.text][lang].toLowerCase()).filter((w) => !text.toLowerCase().includes(w));
  if (lang === "ru" && !text && d.also.trim()) return ""; // no half translation: customers see the Uzbek list instead
  const all = [...words, text].filter(Boolean).join(", ");
  return all && all[0].toUpperCase() + all.slice(1);
};

/** What the server gets for a new cake. */
export function bodyOf(d: Draft, old?: ApiProduct) {
  const weightG = grams(d.weight), uz = ingredients(d, "uz"), ru = ingredients(d, "ru");
  const auto = (name: string, lang: "uz" | "ru", list: string) => (name.trim() && list ? `${name.trim()}. ${TEXTS.withIn[lang]}: ${list[0].toLowerCase()}${list.slice(1)}.` : "");
  return {
    photos: d.photos, category: d.category, name: { uz: d.uz.trim(), ru: d.ru.trim(), en: d.en.trim() },
    description: { uz: d.about.trim() || auto(d.uz, "uz", uz), ru: d.aboutRu.trim() || (d.about.trim() ? "" : auto(d.ru, "ru", ru)), en: old?.description?.en ?? "" },
    price: whole(d.price), weight: weightG ? fmtWeight(weightG, "uz") : "", preorder: d.toOrder, daily_limit: d.toOrder && d.whole && d.limit ? d.limit : null,
    sell_whole: d.whole, sell_portion: d.slices, portion_price: d.slices ? whole(d.slicePrice) : null, sell_kg: d.byKg, kg_price: d.byKg ? whole(d.kgPrice) : null, shelf_hours: whole(d.shelf) || 48,
    composition: {
      ingredients: { uz, ru, en: old?.composition?.ingredients?.en ?? "" }, allergens: d.contains, weightG, portions: whole(d.portions) || Math.max(1, Math.min(100, Math.round(weightG / 125))), // about 125 g a slice
      per100g: d.kcal ? { kcal: num(d.kcal), protein: num(d.protein), fat: num(d.fat), carbs: num(d.carbs) } : null,
    },
  };
}
/** For a cake that is already on the menu: only what the baker changed, so an unchanged photo or text isn't checked again. */
export function changesOf(d: Draft, old: ApiProduct) {
  const now = bodyOf(d, old), was = bodyOf(draftOf(old), old);
  return Object.fromEntries(Object.entries(now).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(was[k as keyof typeof was]))) as Partial<typeof now>;
}
/** These go to CakeOut for a look first; prices, amounts and hours change at once. */
export const REVIEWED = ["category", "name", "description", "weight", "preorder", "photos", "composition"];
