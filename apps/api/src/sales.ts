// Sale variants (whole / portion / by weight), refrigerator stock, pickup QR codes.
import type { Env } from "./env";
import { json, testPlay } from "./env";
import { releaseDoors } from "./doors";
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
  await releaseDoors(env, orderId);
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

/** Cron: a door held for an order that was never saved (the server stopped in between) goes back on sale. */
export const releaseOrphans = (env: Env) => env.DB.prepare(`UPDATE door_items SET status = 'for_sale', order_id = NULL, held_at = NULL
  WHERE status = 'held' AND held_at < datetime('now', '-30 minutes') AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.id = door_items.order_id)`).run();

/** Paid orders whose code can open a door by itself: demo mode right after payment; live, and on the test site (it plays the real thing), only once ready. */
const openableStatuses = (env: Env) => (env.DEMO_PAYMENTS === "1" && !testPlay(env) ? ["paid", "preparing", "ready"] : ["ready"]);
/** …and any paid order that already has something behind a door: the customer doesn't wait for the rest. */
export const openable = (env: Env, status: string, doorsFull: boolean) => openableStatuses(env).includes(status) || (doorsFull && ["paid", "preparing"].includes(status));
export const hasFullDoor = async (env: Env, orderId: string) => !!(await env.DB.prepare(`SELECT 1 FROM door_items WHERE order_id = ? AND status IN ('held', 'opened')`).bind(orderId).first());
