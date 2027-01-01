// Test site only (TEST_PLAY=1 in wrangler.toml, staging): plays the bakers and the fridge staff, so a tester sees what a
// customer would see. Fridges never run empty, and a paid order is baked, loaded and ready within a minute.
// Production never sets TEST_PLAY, and the switch also needs TG_DRY_RUN and demo payments.
import type { Env } from "./env";
import { ensureCompartments, handleEvent, startLoading } from "./locker";
import { setSupplierStatus } from "./orders";
import { RESTOCK_SQL } from "./restock";

export const testPlay = (env: Env) => env.TEST_PLAY === "1" && env.TG_DRY_RUN === "1" && env.DEMO_PAYMENTS === "1";

export async function restockTestFridges(env: Env) {
  if (testPlay(env)) await env.DB.prepare(RESTOCK_SQL).run();
}

const BAKING_AFTER = 10, READY_AFTER = 30; // seconds after payment

/** Moves this customer's paid orders on: what was in the fridge is ready at once, baked cakes by the time since payment. Runs whenever the app asks for its orders. */
export async function playOrders(env: Env, userId: number) {
  if (!testPlay(env)) return;
  const { results } = await env.DB.prepare(
    `SELECT id, point_id, status, EXISTS (SELECT 1 FROM order_items i JOIN products p ON p.id = i.product_id WHERE i.order_id = orders.id AND i.variant = 'whole' AND p.preorder = 1) AS baked, CAST((julianday('now') - julianday(paid_at)) * 86400 AS INTEGER) AS age FROM orders WHERE user_tg_id = ? AND status IN ('paid', 'preparing') AND paid_at IS NOT NULL`,
  ).bind(userId).all<{ id: string; point_id: string; status: string; baked: number; age: number }>();
  for (const o of results) {
    const next = !o.baked || o.age >= READY_AFTER ? "ready" : o.age >= BAKING_AFTER && o.status === "paid" ? "accepted" : null;
    if (!next) continue;
    const { results: bakers } = await env.DB.prepare(`SELECT DISTINCT supplier_id FROM order_items WHERE order_id = ? AND supplier_status IN ('new', 'accepted')`).bind(o.id).all<{ supplier_id: string }>();
    for (const b of bakers) await setSupplierStatus(env, o.id, b.supplier_id, next);
    if (next !== "ready") continue;
    let s = await startLoading(env, o.id, "system:test-play");
    if ("error" in s && s.error === "no_free_compartment") { // testers rarely collect everything: give the fridge more doors
      await env.DB.prepare(`UPDATE points SET cells = cells + 4 WHERE id = ?`).bind(o.point_id).run();
      await ensureCompartments(env, o.point_id);
      s = await startLoading(env, o.id, "system:test-play");
    }
    if (!("error" in s)) await handleEvent(env, o.point_id, { type: "door_closed", compartmentId: s.compartmentId }, "system:test-play");
  }
}
