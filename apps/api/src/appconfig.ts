// What admins can change in the customer app without a release: colours, home sections, features, a notice, any text.
// Only the differences from the app's own defaults (apps/web/customer/config.ts) are stored, as one JSON value.
// The version before the last change is kept, so one tap undoes a mistake.
import type { Env } from "./env";
import { json } from "./env";

type L = { uz: string; ru: string; en: string };
export type AppConfig = {
  theme?: { brand?: string; radius?: number; font?: string };
  home?: { id: string; on: boolean }[];
  features?: Record<string, boolean>;
  notice?: { on: boolean; text: L };
  texts?: Record<string, L>;
};
const KEY = "app_config", PREV = "app_config_prev";
export const FONTS = ["onest", "inter", "lora"];

/** White text sits on the brand colour, so it must stay readable (WCAG AA, 4.5:1). */
export function contrastWithWhite(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isL = (v: unknown, max: number): v is L => isObj(v) && ["uz", "ru", "en"].every((k) => typeof v[k] === "string" && (v[k] as string).length <= max);
const ID = /^[A-Za-z][A-Za-z0-9]{0,29}$/;

/** Returns the cleaned config (unknown fields dropped) or an error code. */
export function cleanConfig(input: unknown): { config: AppConfig } | { error: string } {
  if (!isObj(input)) return { error: "bad_config" };
  const out: AppConfig = {};
  if (input.theme !== undefined) {
    if (!isObj(input.theme)) return { error: "bad_theme" };
    const { brand, radius, font } = input.theme;
    out.theme = {};
    if (brand !== undefined) {
      if (typeof brand !== "string" || !/^#[0-9a-f]{6}$/i.test(brand)) return { error: "bad_colour" };
      if (contrastWithWhite(brand) < 4.5) return { error: "colour_too_light" };
      out.theme.brand = brand.toLowerCase();
    }
    if (radius !== undefined) {
      if (!Number.isInteger(radius) || (radius as number) < 0 || (radius as number) > 28) return { error: "bad_radius" };
      out.theme.radius = radius as number;
    }
    if (font !== undefined) {
      if (!FONTS.includes(font as string)) return { error: "bad_font" };
      out.theme.font = font as string;
    }
  }
  if (input.home !== undefined) {
    const h = input.home;
    if (!Array.isArray(h) || h.length > 20 || !h.every((x) => isObj(x) && typeof x.id === "string" && ID.test(x.id) && typeof x.on === "boolean")) return { error: "bad_home" };
    if (new Set(h.map((x) => x.id)).size !== h.length) return { error: "bad_home" };
    out.home = h.map((x) => ({ id: x.id, on: x.on }));
  }
  if (input.features !== undefined) {
    if (!isObj(input.features) || !Object.entries(input.features).every(([k, v]) => ID.test(k) && typeof v === "boolean") || Object.keys(input.features).length > 30) return { error: "bad_features" };
    out.features = input.features as Record<string, boolean>;
  }
  if (input.notice !== undefined) {
    if (!isObj(input.notice) || typeof input.notice.on !== "boolean" || !isL(input.notice.text, 200)) return { error: "bad_notice" };
    const { uz, ru, en } = input.notice.text;
    if (input.notice.on && !uz.trim()) return { error: "notice_text_required" };
    out.notice = { on: input.notice.on, text: { uz, ru, en } };
  }
  if (input.texts !== undefined) {
    if (!isObj(input.texts) || Object.keys(input.texts).length > 300 || !Object.entries(input.texts).every(([k, v]) => ID.test(k) && isL(v, 200))) return { error: "bad_texts" };
    out.texts = Object.fromEntries(Object.entries(input.texts as Record<string, L>).map(([k, { uz, ru, en }]) => [k, { uz, ru, en }]));
  }
  return { config: out };
}

export async function readConfig(env: Env): Promise<{ config: AppConfig; canUndo: boolean }> {
  const { results } = await env.DB.prepare(`SELECT key, value FROM settings WHERE key IN ('${KEY}', '${PREV}')`).all<{ key: string; value: string }>();
  const m = Object.fromEntries(results.map((r) => [r.key, r.value]));
  return { config: json<AppConfig>(m[KEY], {}), canUndo: m[PREV] !== undefined };
}

const put = (env: Env, key: string, value: string) =>
  env.DB.prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`).bind(key, value);

export async function saveConfig(env: Env, config: AppConfig) {
  const cur = await env.DB.prepare(`SELECT value FROM settings WHERE key = ?`).bind(KEY).first<{ value: string }>();
  await env.DB.batch([put(env, PREV, cur?.value ?? "{}"), put(env, KEY, JSON.stringify(config))]);
}

/** Swap back to the version before the last change (doing it twice returns to where you were). */
export async function undoConfig(env: Env) {
  const prev = await env.DB.prepare(`SELECT value FROM settings WHERE key = ?`).bind(PREV).first<{ value: string }>();
  if (!prev) return false;
  await saveConfig(env, json<AppConfig>(prev.value, {}));
  return true;
}
