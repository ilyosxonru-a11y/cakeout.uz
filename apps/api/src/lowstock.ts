// Low-stock alerts: after a paid order takes items from a fridge, the supplier gets a Telegram message
// when what's left drops to its warning level ("only 2 left") or runs out ("sold out"), once per drop.
// Restocking above the level (or items coming back from a cancel/refund) re-arms the alert.
import type { Env } from "./env";
import { json } from "./env";
import { FRESH } from "./freshness";
import { esc, sendMessage } from "./telegram";

export type Limits = { whole: number; portion: number; kgG: number };
type L = { uz?: string; ru?: string };

/** Warning level in stock units (pieces; grams for kg). */
export const limitFor = (l: { low_whole: number; low_portion: number; low_kg_g: number }, variant: string) =>
  variant === "whole" ? l.low_whole : variant === "portion" ? l.low_portion : l.low_kg_g;
/** 0 = fine, 1 = low, 2 = sold out. */
export const levelOf = (qty: number, limit: number, variant: string) => (qty <= 0 || (variant === "kg" && qty < 100) ? 2 : qty <= limit ? 1 : 0);

export function cleanLimits(b: Partial<Limits>): Limits | null {
  const ok = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
  return ok(b.whole, 100) && ok(b.portion, 200) && ok(b.kgG, 50_000) ? { whole: b.whole!, portion: b.portion!, kgG: b.kgG! } : null;
}

const T = {
  low: { uz: "📉 Kam qoldi:", ru: "📉 Заканчивается:" },
  out: { uz: "⛔ Tugadi:", ru: "⛔ Закончилось:" },
  btn: { uz: "🧊 Muzlatgichni to'ldirish", ru: "🧊 Пополнить холодильник" },
  unit: { whole: { uz: "ta", ru: "шт" }, portion: { uz: "porsiya", ru: "порц." } } as Record<string, L>,
  v: { whole: { uz: "butun", ru: "целиком" }, portion: { uz: "porsiya", ru: "порциями" }, kg: { uz: "vazn bo'yicha", ru: "на вес" } } as Record<string, L>,
};

type Row = { point_id: string; product_id: string; variant: string; qty: number; low_notified: number; low_whole: number; low_portion: number; low_kg_g: number; owner_tg_id: number | null; lang: string | null; pname: string; ptname: string; fresh: number };

/** Run after an order is paid: alert suppliers whose fridge rows from this order dropped low or ran out. */
export async function checkLowStock(env: Env, orderId: string) {
  const { results } = await env.DB.prepare(
    `SELECT st.point_id, st.product_id, st.variant, st.qty, st.low_notified, s.low_whole, s.low_portion, s.low_kg_g, s.owner_tg_id, u.lang,
       p.name AS pname, pt.name AS ptname, (${FRESH.replaceAll("best_before", "st.best_before")}) AS fresh
     FROM order_items i JOIN orders o ON o.id = i.order_id
     JOIN point_stock st ON st.point_id = o.point_id AND st.product_id = i.product_id AND st.variant = i.variant
     JOIN products p ON p.id = i.product_id JOIN suppliers s ON s.id = p.supplier_id JOIN points pt ON pt.id = o.point_id
     LEFT JOIN users u ON u.tg_id = s.owner_tg_id
     WHERE i.order_id = ? AND i.reserved = 1`,
  ).bind(orderId).all<Row>();
  const hits = results
    .filter((r) => r.fresh) // expired loads are handled by the freshness reminders
    .map((r) => ({ r, level: levelOf(r.qty, limitFor(r, r.variant), r.variant) }))
    .filter((x) => x.level > x.r.low_notified);
  if (!hits.length) return 0;
  await env.DB.batch(hits.map(({ r, level }) => env.DB.prepare(`UPDATE point_stock SET low_notified = ? WHERE point_id = ? AND product_id = ? AND variant = ?`)
    .bind(level, r.point_id, r.product_id, r.variant)));

  const bySupplier = new Map<number, typeof hits>();
  for (const h of hits) if (h.r.owner_tg_id) bySupplier.set(h.r.owner_tg_id, [...(bySupplier.get(h.r.owner_tg_id) ?? []), h]);
  for (const [chat, hs] of bySupplier) {
    const lg = hs[0].r.lang === "ru" ? "ru" : "uz";
    const line = ({ r, level }: (typeof hs)[number]) => {
      const left = r.variant === "kg" ? `${r.qty} ${lg === "ru" ? "г" : "g"}` : `${r.qty} ${T.unit[r.variant][lg]}`;
      return `${level === 2 ? T.out[lg] : T.low[lg]} ${esc(json<L>(r.ptname, {})[lg] ?? r.point_id)} — ${esc(json<L>(r.pname, {})[lg] ?? r.product_id)} (${T.v[r.variant][lg]})${level === 2 ? "" : `: ${left}`}`;
    };
    await sendMessage(env, chat, hs.map(line).join("\n"), [[{ text: T.btn[lg], web_app: { url: `${env.SITE_ORIGIN}/partner/#book` } }]]);
  }
  return hits.length;
}

/** After stock goes up (cancel, refund, reload): re-arm the alert for rows back above their level. */
export async function rearmLowStock(env: Env, pointId: string, productId: string, variant: string) {
  await env.DB.prepare(
    `UPDATE point_stock SET low_notified = 0 WHERE point_id = ? AND product_id = ? AND variant = ? AND qty > (
       SELECT CASE ? WHEN 'whole' THEN s.low_whole WHEN 'portion' THEN s.low_portion ELSE s.low_kg_g END
       FROM products p JOIN suppliers s ON s.id = p.supplier_id WHERE p.id = ?)`,
  ).bind(pointId, productId, variant, variant, productId).run();
}

/** Admin: every fridge row that's low or sold out right now (fresh loads only). */
export async function lowStockList(env: Env) {
  const { results } = await env.DB.prepare(
    `SELECT st.point_id, st.product_id, st.variant, st.qty, st.updated_at, s.name AS supplier, p.name AS pname, pt.name AS ptname,
       CASE st.variant WHEN 'whole' THEN s.low_whole WHEN 'portion' THEN s.low_portion ELSE s.low_kg_g END AS lim
     FROM point_stock st JOIN products p ON p.id = st.product_id JOIN suppliers s ON s.id = p.supplier_id JOIN points pt ON pt.id = st.point_id
     WHERE p.active = 1 AND p.review_status = 'approved' AND (${FRESH.replaceAll("best_before", "st.best_before")})
       AND st.qty <= CASE st.variant WHEN 'whole' THEN s.low_whole WHEN 'portion' THEN s.low_portion ELSE s.low_kg_g END
     ORDER BY st.qty ASC, pt.id LIMIT 200`,
  ).all<Record<string, unknown>>();
  return results.map((r) => ({ ...r, pname: json(r.pname as string, null), ptname: json(r.ptname as string, null) }));
}
