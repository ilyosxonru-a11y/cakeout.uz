// ─────────────────────────────────────────────────────────────────────────────
// The customer app's design and features, in one place.
//   • Admin → "App design" changes all of this live, without a release or a new APK.
//   • This file holds the defaults, and what can be switched at all.
// Add a home section: write it in screens/Home.tsx (SECTIONS) and list it in HOME below. It then appears in Admin by itself.
// Add a feature switch: add it to FEATURES and check `on("name")` where it matters.
// ─────────────────────────────────────────────────────────────────────────────
import type { L10n } from "@/lib/data";
import { TEXTS, type TextKey } from "./texts";

export const THEME = { brand: "#b8234a", radius: 16, font: "onest" };
export type Theme = typeof THEME;

export const BRANDS = ["#b8234a", "#7a2e8e", "#1e5e38", "#8a4b12", "#1f5fa8", "#2b1420"];
export const FONTS = [
  { id: "onest", name: "Onest", css: "var(--font-onest)" },
  { id: "inter", name: "Inter", css: "var(--font-inter)" },
  { id: "lora", name: "Lora", css: "var(--font-lora)" },
];

export type SectionId = "notice" | "fridge" | "order" | "cakes" | "categories" | "favourites" | "how" | "partner";
/** Home page sections in their default order. `site` = only on the website, not in the apps. */
export const HOME: { id: SectionId; on: boolean; site?: boolean; label: L10n }[] = [
  { id: "notice", on: true, label: { uz: "E'lon", ru: "Объявление", en: "Notice" } },
  { id: "fridge", on: true, label: { uz: "Muzlatkichda hozir", ru: "Сейчас в холодильнике", en: "In the fridge now" } },
  { id: "order", on: true, label: { uz: "Faol buyurtma", ru: "Активный заказ", en: "Active order" } },
  { id: "cakes", on: true, label: { uz: "Butun tortlar", ru: "Целые торты", en: "Whole cakes" } },
  { id: "categories", on: true, label: { uz: "Bo'limlar", ru: "Категории", en: "Categories" } },
  { id: "favourites", on: false, label: { uz: "Sevimlilar", ru: "Избранное", en: "Favourites" } },
  { id: "how", on: true, site: true, label: { uz: "Qanday ishlaydi (sayt)", ru: "Как это работает (сайт)", en: "How it works (website)" } },
  { id: "partner", on: true, site: true, label: { uz: "Hamkor bo'lish (sayt)", ru: "Стать партнёром (сайт)", en: "Become a partner (website)" } },
];

export type FeatureId = "search" | "favourites" | "reorder" | "rating" | "pickupDay" | "drawings";
export const FEATURES: { id: FeatureId; on: boolean; label: L10n }[] = [
  { id: "search", on: true, label: { uz: "Qidiruv", ru: "Поиск", en: "Search" } },
  { id: "favourites", on: true, label: { uz: "Sevimlilar (yurakcha)", ru: "Избранное (сердечко)", en: "Favourites (heart)" } },
  { id: "reorder", on: true, label: { uz: "Yana olish tugmasi", ru: "Кнопка «Повторить»", en: "Reorder button" } },
  { id: "rating", on: true, label: { uz: "Baholash", ru: "Оценки", en: "Ratings" } },
  { id: "pickupDay", on: true, label: { uz: "Tort uchun kun tanlash", ru: "Выбор дня для торта", en: "Choose a day for cakes" } },
  { id: "drawings", on: true, label: { uz: "Namuna mahsulotlar: rasm o'rniga chizma", ru: "Образцы: рисунки вместо фото", en: "Sample products: drawings instead of photos" } },
];

/** What Admin saved: only the differences. Shape checked by apps/api/src/appconfig.ts. */
export type Saved = {
  theme?: Partial<Theme>;
  home?: { id: string; on: boolean }[];
  features?: Record<string, boolean>;
  notice?: { on: boolean; text: L10n };
  texts?: Record<string, L10n>;
};
export type Config = { theme: Theme; home: { id: SectionId; on: boolean }[]; features: Record<FeatureId, boolean>; notice: { on: boolean; text: L10n }; texts: Partial<Record<TextKey, L10n>> };

/** Defaults + saved changes. Names this version doesn't know are ignored; new ones take their default place. */
export function merge(s: Saved | null | undefined): Config {
  const known = (s?.home ?? []).filter((x) => HOME.some((h) => h.id === x.id)) as Config["home"];
  const home = [...known];
  HOME.forEach((h, i) => { if (!home.some((x) => x.id === h.id)) home.splice(Math.min(i, home.length), 0, { id: h.id, on: h.on }); });
  return {
    theme: { ...THEME, ...s?.theme },
    home,
    features: Object.fromEntries(FEATURES.map((f) => [f.id, s?.features?.[f.id] ?? f.on])) as Config["features"],
    notice: s?.notice ?? { on: false, text: { uz: "", ru: "", en: "" } },
    texts: Object.fromEntries(Object.entries(s?.texts ?? {}).filter(([k]) => k in TEXTS)) as Config["texts"],
  };
}

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
const mix = (a: string, b: string, part: number) => `#${rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * part).toString(16).padStart(2, "0")).join("")}`;

/** Every shade comes from the one brand colour, so changing it recolours the whole app. */
export function themeVars(t: Theme): Record<string, string> {
  return {
    "--brand": t.brand,
    "--brand-dark": mix(t.brand, "#000000", 0.18),
    "--brand-text": mix(t.brand, "#000000", 0.14),
    "--brand-soft": mix(t.brand, "#ffffff", 0.88),
    "--brand-mid": mix(t.brand, "#ffffff", 0.78),
    "--r": `${t.radius}px`,
    "--r-big": `${Math.round(t.radius * 1.6)}px`,
    "--app-font": FONTS.find((f) => f.id === t.font)?.css ?? FONTS[0].css,
  };
}
