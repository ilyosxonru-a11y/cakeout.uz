// Sale variants (whole / portion / by weight), refrigerator stock, pickup QR codes.
import type { Env } from "./env";
import { json } from "./env";
import { FRESH } from "./freshness";
import { rearmLowStock } from "./lowstock";

export type Variant = "whole" | "portion" | "kg";
export const VARIANTS: Variant[] = ["whole", "portion", "kg"];

export type SaleRow = {
  id: string; price: number; preorder: number; composition: string | null;
  sell_whole: number; sell_portion: number; portion_price: number | null; sell_kg: number; kg_price: number | null;
};

/**
 * Price and weight of one unit of a variant, or null if the product isn't sold that way.
 * kg is sold in 100 g units: unit price = price per kg / 10, unit weight = 100 g.
 */
export function unitOf(p: SaleRow, v: Variant): { price: number; weightG: number | null } | null {
  const c = json<{ weightG?: number; portions?: number } | null>(p.composition, null);
  if (v === "whole") return p.sell_whole ? { price: p.price, weightG: c?.weightG ?? null } : null;
  if (v === "portion") return p.sell_portion && p.portion_price && c?.portions && c.portions > 1 && c.weightG
    ? { price: p.portion_price, weightG: Math.round(c.weightG / c.portions) } : null;
  return p.sell_kg && p.kg_price ? { price: Math.round(p.kg_price / 10), weightG: 100 } : null;
}

/** Made-to-order whole cakes are baked for the order; everything else must be in the refrigerator. */
export const needsStock = (p: SaleRow, v: Variant) => !(p.preorder && v === "whole");

/** Stock units for a line: pieces for whole/portion, grams for kg (qty is in 100 g units). */
export const stockUnits = (v: Variant, qty: number) => (v === "kg" ? qty * 100 : qty);

/** Take stock for one line; false if there isn't enough fresh stock (atomic per line). */
export async function takeStock(env: Env, pointId: string, productId: string, v: Variant, qty: number) {
  const r = await env.DB.prepare(
    `UPDATE point_stock SET qty = qty - ?, updated_at = datetime('now') WHERE point_id = ? AND product_id = ? AND variant = ? AND qty >= ? AND ${FRESH}`,
  ).bind(stockUnits(v, qty), pointId, productId, v, stockUnits(v, qty)).run();
  return r.meta.changes === 1;
}

export async function putBackStock(env: Env, pointId: string, productId: string, v: Variant, qty: number) {
  await env.DB.prepare(
    `INSERT INTO point_stock (point_id, product_id, variant, qty) VALUES (?, ?, ?, ?)
     ON CONFLICT(point_id, product_id, variant) DO UPDATE SET qty = qty + excluded.qty, updated_at = datetime('now')`,
  ).bind(pointId, productId, v, stockUnits(v, qty)).run();
  await rearmLowStock(env, pointId, productId, v);
}

/** Cancel an unpaid order and return its reserved stock to the refrigerator. */
export async function cancelOrder(env: Env, orderId: string) {
  const o = await env.DB.prepare(`UPDATE orders SET status = 'cancelled', updated_at = datetime('now') WHERE id = ? AND status = 'awaiting_payment' RETURNING point_id`)
    .bind(orderId).first<{ point_id: string }>();
  if (!o) return false;
  const { results } = await env.DB.prepare(`SELECT product_id, variant, qty FROM order_items WHERE order_id = ? AND reserved = 1`).bind(orderId)
    .all<{ product_id: string; variant: Variant; qty: number }>();
  for (const i of results) await putBackStock(env, o.point_id, i.product_id, i.variant, i.qty);
  await env.DB.prepare(`UPDATE order_items SET reserved = 0 WHERE order_id = ?`).bind(orderId).run();
  return true;
}

/** Unpaid orders hold stock for 30 minutes, then it goes back on sale. */
export async function releaseStale(env: Env) {
  const { results } = await env.DB.prepare(
    `SELECT id FROM orders WHERE status = 'awaiting_payment' AND created_at < datetime('now', '-30 minutes') LIMIT 50`,
  ).all<{ id: string }>();
  for (const o of results) await cancelOrder(env, o.id);
}

// ── Pickup QR: "CO1.<orderId>.<code>.<sig>", signed so it can't be forged or edited ──
async function sig(secret: string, data: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const b = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`qr:${data}`)));
  return [...b.slice(0, 6)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
export async function qrPayload(env: Env, orderId: string, code: string) {
  return `CO1.${orderId}.${code}.${await sig(env.SESSION_SECRET, `${orderId}.${code}`)}`;
}
export async function parseQr(env: Env, payload: string): Promise<{ orderId: string; code: string } | null> {
  const m = payload.trim().match(/^CO1\.([A-Z0-9]{8})\.(\d{6})\.([0-9a-f]{12})$/);
  if (!m) return null;
  return (await sig(env.SESSION_SECRET, `${m[1]}.${m[2]}`)) === m[3] ? { orderId: m[1], code: m[2] } : null;
}

/** Which order states let the QR open the door: demo mode right after payment, live only once ready. */
export const openableStatuses = (env: Env) => (env.DEMO_PAYMENTS === "1" ? ["paid", "preparing", "ready"] : ["ready"]);
