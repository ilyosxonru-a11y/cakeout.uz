// Test site only (TEST_PLAY=1 in wrangler.toml, staging): plays the bakers and the fridge staff, so a tester sees what a
// customer would see. Fridges never run empty, and a paid order is baked, loaded and ready within a minute.
// Production never sets TEST_PLAY, and the switch also needs the test site and demo payments (testPlay in env.ts).
import { closeItem, takeDoor, WAITING } from "./doors";
import { testPlay, type Env } from "./env";
import { sqlUtcIn } from "./freshness";
import { ensureCompartments } from "./locker";
import { setSupplierStatus } from "./orders";
import { RESTOCK_SQL } from "./restock";
import type { Variant } from "./sales";
import { bakeryInUse } from "./testbakery";

export async function restockTestFridges(env: Env) {
  if (testPlay(env)) await env.DB.prepare(RESTOCK_SQL).run();
}

const BAKING_AFTER = 10, READY_AFTER = 30; // seconds after payment

type Line = { order_id: string; point_id: string; supplier_id: string; product_id: string; variant: Variant; units: number; supplier_status: string; reserved: number; age: number; g: number | null };
/**
 * Moves this customer's paid orders on, line by line through the same doors the bakers use: what was in the fridge is ready
 * at once, baked cakes by the time since payment. Runs whenever the app asks for its orders. While a tester runs the sample
 * bakery (testbakery.ts), its cakes wait for them.
 */
export async function playOrders(env: Env, userId: number) {
  if (!testPlay(env)) return;
  const { results } = await env.DB.prepare(
    `SELECT w.order_id, w.point_id, w.supplier_id, w.product_id, w.variant, w.units, w.supplier_status, i.reserved, i.unit_weight_g AS g, CAST((julianday('now') - julianday(w.paid_at)) * 86400 AS INTEGER) AS age
     FROM (${WAITING}) w JOIN orders o ON o.id = w.order_id AND o.user_tg_id = ? JOIN order_items i ON i.order_id = w.order_id AND i.product_id = w.product_id AND i.variant = w.variant ORDER BY i.reserved DESC, w.paid_at`,
  ).bind(userId).all<Line>();
  if (!results.length) return;
  const busy = await bakeryInUse(env);
  let doors = 3; // per call; the app asks again in a few seconds
  for (const l of results) {
    if (!l.reserved && (l.supplier_id === busy || l.age < BAKING_AFTER)) continue;
    if (!l.reserved && l.age < READY_AFTER) { if (l.supplier_status === "new") await setSupplierStatus(env, l.order_id, l.supplier_id, "accepted"); continue; }
    const each = l.variant === "whole" && l.units <= 3 ? 1 : l.units; // one door per cake; a pile of small boxes shares one
    for (let left = l.units; left > 0; left -= each) {
      if (!doors--) return;
      await bring(env, l, each);
    }
  }
}

async function bring(env: Env, l: Line, qty: number) {
  const item = { pointId: l.point_id, supplierId: l.supplier_id, productId: l.product_id, variant: l.variant, qty, bestBefore: sqlUtcIn(48), orderId: l.order_id, big: (l.g ?? 0) >= 1000, by: "system:test-play" };
  let d = await takeDoor(env, item);
  if (!d) { // testers rarely collect everything: give the fridge more doors
    await env.DB.prepare(`UPDATE points SET cells = cells + 4 WHERE id = ?`).bind(l.point_id).run();
    await ensureCompartments(env, l.point_id);
    d = await takeDoor(env, item);
  }
  if (d) await closeItem(env, d.compartmentId, item.by);
}
