// Product approval: suppliers submit photos + details, CakeOut approves before anything is listed.
import type { Env } from "./env";
import { json } from "./env";
import { bakeryChats } from "./staff";
import { esc, fmtSum, nameIn, sendMessage, tg } from "./telegram";

export const ALLERGENS = ["gluten", "milk", "eggs", "nuts", "sesame"] as const;
export const CATEGORIES = ["cakes", "desserts", "cookies", "national"];
export const MAX_PHOTOS = 5;
export const MAX_PHOTO_BYTES = 1_500_000; // the app resizes before upload; this is a safety cap

type L = { uz?: string; ru?: string; en?: string };
export type Composition = { ingredients: L; allergens: string[]; per100g?: { kcal: number; protein: number; fat: number; carbs: number } | null; weightG: number; portions: number };
export type Submission = { category: string; name: L; description: L; price: number; weight?: string; preorder?: boolean; photos: string[]; composition: Composition; stock?: number | null; active?: boolean; daily_limit?: number | null } & SaleOptions;

/** How a product is sold: whole, by ready-cut portion, and/or by weight (price per kg). Not reviewed. */
export type SaleOptions = { sell_whole?: boolean; sell_portion?: boolean; portion_price?: number | null; sell_kg?: boolean; kg_price?: number | null; shelf_hours?: number };
export const SALE_FIELDS = ["sell_whole", "sell_portion", "portion_price", "sell_kg", "kg_price"] as const;

export function validateSale(p: SaleOptions & { composition?: Partial<Composition> }): string | null {
  const whole = p.sell_whole ?? true;
  if (!whole && !p.sell_portion && !p.sell_kg) return "no_sale_mode";
  const price = (v: unknown) => Number.isInteger(v) && (v as number) > 0 && (v as number) <= 50_000_000;
  if (p.sell_portion && (!price(p.portion_price) || (p.composition?.portions ?? 0) < 2)) return "bad_portion_price";
  if (p.sell_kg && !price(p.kg_price)) return "bad_kg_price";
  if (p.shelf_hours !== undefined && (!Number.isInteger(p.shelf_hours) || p.shelf_hours < 1 || p.shelf_hours > 2160)) return "bad_shelf_hours";
  return null;
}
/** Sale options as DB columns (undefined = leave unchanged). */
export const saleCols = (p: SaleOptions) => ({
  sell_whole: p.sell_whole === undefined ? undefined : p.sell_whole ? 1 : 0,
  sell_portion: p.sell_portion === undefined ? undefined : p.sell_portion ? 1 : 0,
  portion_price: p.portion_price,
  sell_kg: p.sell_kg === undefined ? undefined : p.sell_kg ? 1 : 0,
  kg_price: p.kg_price,
  shelf_hours: p.shelf_hours,
});

const isPhotoRef = (s: unknown) => typeof s === "string" && /^ph_[a-z0-9]{16}$/.test(s);
const num = (v: unknown, max: number) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max;

export const validPrice = (v: unknown) => Number.isInteger(v) && (v as number) > 0 && (v as number) <= 50_000_000;

/** Everything CakeOut needs to judge a product. Returns an error code or null. `had` = photos the product already has. */
export function validateSubmission(p: Partial<Submission>, had: string[] = []): string | null {
  if (!CATEGORIES.includes(p.category ?? "")) return "bad_category";
  if ((p.name?.uz ?? "").trim().length < 2) return "name_uz_required";
  // Upper limits keep the catalog, bot messages and the database sane.
  const tooLong = (o: L | undefined, max: number) => Object.values(o ?? {}).some((v) => typeof v === "string" && v.length > max);
  if (tooLong(p.name, 120) || tooLong(p.description, 2000) || tooLong(p.composition?.ingredients, 1500) || (p.weight ?? "").length > 40) return "text_too_long";
  if ((p.description?.uz ?? "").trim().length < 10) return "description_required";
  if (!validPrice(p.price)) return "bad_price";
  if (!Array.isArray(p.photos) || p.photos.length < 1) return "photo_required";
  if (p.photos.length > MAX_PHOTOS || !p.photos.every((x) => had.includes(x) || isPhotoRef(x))) return "bad_photos";
  const c = p.composition;
  if (!c || (c.ingredients?.uz ?? "").trim().length < 3) return "ingredients_required";
  if (!Array.isArray(c.allergens) || !c.allergens.every((a) => (ALLERGENS as readonly string[]).includes(a))) return "bad_allergens";
  if (!Number.isInteger(c.weightG) || c.weightG <= 0 || c.weightG > 20_000) return "bad_weight";
  if (!Number.isInteger(c.portions) || c.portions < 1 || c.portions > 100) return "bad_portions";
  const sale = validateSale(p);
  if (sale) return sale;
  if (c.per100g && !(num(c.per100g.kcal, 1000) && num(c.per100g.protein, 100) && num(c.per100g.fat, 100) && num(c.per100g.carbs, 100))) return "bad_nutrition";
  return null;
}

/** Fields whose change sends an approved product back to review (price/stock/on-sale don't). */
export const REVIEWED_FIELDS = ["category", "name", "description", "weight", "preorder", "photos", "composition"] as const;

export const photoPublicUrl = (env: Env, ref: string, origin: string) => `${origin}/photo/${ref.replace(/^ph_/, "")}`;

/** Tell every admin about a submission: main photo + details + Approve / Reject buttons. */
export async function notifyReview(env: Env, productId: string, origin: string, isChange: boolean) {
  const p = await env.DB.prepare(
    `SELECT p.*, s.name AS supplier FROM products p JOIN suppliers s ON s.id = p.supplier_id WHERE p.id = ?`,
  ).bind(productId).first<Record<string, unknown>>();
  if (!p) return;
  const name = json<L>(p.name as string, {});
  const desc = json<L>(p.description as string, {});
  const comp = json<Composition | null>(p.composition as string, null);
  const photos = json<string[]>(p.photos as string, []);
  const caption = [
    `${isChange ? "✏️ O'zgartirish / Изменение" : "🆕 Yangi mahsulot / Новый товар"} — <b>${esc(p.supplier as string)}</b>`,
    `<b>${esc(name.uz ?? "")}</b>${name.ru ? ` / ${esc(name.ru)}` : ""}`,
    `${fmtSum(p.price as number)} · ${esc((p.weight as string) || `${comp?.weightG ?? "?"} g`)} · ${comp?.portions ?? "?"} porsiya · ${photos.length} 📷`,
    desc.uz ? esc(desc.uz).slice(0, 300) : "",
    comp ? `🧾 ${esc(comp.ingredients.uz ?? "").slice(0, 300)}` : "",
    comp?.allergens?.length ? `⚠️ ${comp.allergens.join(", ")}` : "",
  ].filter(Boolean).join("\n").slice(0, 1000);
  const buttons = { inline_keyboard: [[{ text: "✅ Tasdiqlash / Одобрить", callback_data: `rv:a:${productId}` }, { text: "✖️ Rad etish / Отклонить", callback_data: `rv:r:${productId}` }],
    [{ text: "🔎 Batafsil / Подробнее", url: `${env.SITE_ORIGIN}/admin/#review` }]] };
  for (const admin of (env.ADMIN_TG_IDS ?? "").split(",").map((s) => Number(s.trim())).filter(Boolean)) {
    const sent = photos[0] ? await tg(env, "sendPhoto", { chat_id: admin, photo: photoPublicUrl(env, photos[0], origin), caption, parse_mode: "HTML", reply_markup: buttons }) : null;
    if (!sent) await sendMessage(env, admin, caption, buttons.inline_keyboard);
  }
}

/** Approve or reject; the supplier is told the result in Telegram. */
export async function decideReview(env: Env, productId: string, approve: boolean, note: string) {
  const r = await env.DB.prepare(
    `UPDATE products SET review_status = ?, review_note = ?, reviewed_at = datetime('now') WHERE id = ? AND review_status = 'pending'`,
  ).bind(approve ? "approved" : "rejected", approve ? null : note.slice(0, 500) || null, productId).run();
  if (!r.meta.changes) return false;
  const p = await env.DB.prepare(`SELECT name, supplier_id FROM products WHERE id = ?`).bind(productId).first<{ name: string; supplier_id: string }>();
  for (const chat of p ? await bakeryChats(env, p.supplier_id) : []) {
    const n = nameIn(p!.name, "uz");
    const ru = chat.lang === "ru";
    const text = approve
      ? (ru ? `✅ Товар «${n}» одобрен и появился в меню CakeOut. Можно готовить!` : `✅ «${n}» tasdiqlandi va CakeOut menyusiga qo'shildi. Tayyorlashingiz mumkin!`)
      : (ru ? `✖️ Товар «${n}» не одобрен.` : `✖️ «${n}» tasdiqlanmadi.`) + (note ? `\n\n💬 ${esc(note)}` : "") +
        (ru ? "\n\nИсправьте и отправьте снова в приложении партнёра." : "\n\nTuzatib, hamkor ilovasida qayta yuboring.");
    await sendMessage(env, chat.id, text, [[{ text: ru ? "🧁 Приложение партнёра" : "🧁 Hamkor ilovasi", web_app: { url: `${env.SITE_ORIGIN}/partner/?s=menu` } }]]);
  }
  return true;
}
