// Brand colour, corners and font of both apps. These are the defaults; Admin → "App design" changes them live.
export const THEME = { brand: "#d11f4c", radius: 18, font: "onest" };
export type Theme = typeof THEME;

export const BRANDS = ["#d11f4c", "#b8234a", "#7a2e8e", "#1e5e38", "#8a4b12", "#1f5fa8", "#2b1420"];
export const FONTS = [
  { id: "onest", name: "Onest", css: "var(--font-onest)" },
  { id: "inter", name: "Inter", css: "var(--font-inter)" },
  { id: "lora", name: "Lora", css: "var(--font-lora)" },
];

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
