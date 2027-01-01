// What is behind the fridge doors, item by item (table door_items). Bakers put one item behind one door, for an order or
// for sale; paying for an item that is already there makes the order ready at once.
// Every order line comes from one place: a door (from_door = 1), the older counted stock (reserved = 1, point_stock), or
// the oven (baked for this order). locker_assignments stays the operators' way: one door for all that is left of an order.
import type { Env } from "./env";
import { FRESH } from "./freshness";
import type { Variant } from "./sales";
import { releaseCredential, renewCode } from "./security";
import { nameIn, sendMessage } from "./telegram";

const BEHIND = `('held', 'opened', 'collected')`;

/** Order lines that still have to be put behind a door; units = pieces, grams for kg. Narrow it with " AND order_id = ?" and the like. */
export const WAITING = `SELECT * FROM (
  SELECT i.order_id, o.point_id, i.supplier_id, i.product_id, i.variant, i.name, i.price, i.unit_weight_g, i.supplier_status, o.paid_at,
    COALESCE(o.due_date, o.pickup_date, date(o.created_at, '+5 hours', '+1 day')) AS due,
    (i.qty - i.refunded_qty) * CASE i.variant WHEN 'kg' THEN 100 ELSE 1 END
      - COALESCE((SELECT SUM(d.qty) FROM door_items d WHERE d.order_id = i.order_id AND d.product_id = i.product_id AND d.variant = i.variant AND d.status IN ${BEHIND}), 0) AS units
  FROM order_items i JOIN orders o ON o.id = i.order_id
  WHERE o.status IN ('paid', 'preparing', 'ready') AND i.qty > i.refunded_qty AND i.supplier_status != 'rejected'
    AND NOT EXISTS (SELECT 1 FROM locker_assignments a WHERE a.order_id = i.order_id AND a.status IN ('loading', 'loaded', 'opened', 'collected'))
) WHERE units > 0`;
/** Doors that waiting lines need: one per whole cake, one per line of slices or weighed sweets. */
export const DOORS_NEEDED = `COALESCE(SUM(CASE variant WHEN 'whole' THEN units ELSE 1 END), 0)`;

// ── Buying what is behind a door ──
/** Hold `units` of a product for an order, oldest first. All or nothing, so two customers can't get the same door. */
export async function holdDoors(env: Env, pointId: string, productId: string, v: Variant, units: number, orderId: string) {
  const sale = `point_id = ?1 AND product_id = ?2 AND variant = ?3 AND status = 'for_sale' AND ${FRESH}`;
  const { results: sizes } = await env.DB.prepare(`SELECT qty, COUNT(*) AS n FROM door_items WHERE ${sale} GROUP BY qty ORDER BY MIN(best_before), qty`)
    .bind(pointId, productId, v).all<{ qty: number; n: number }>();
  for (const s of sizes) {
    const n = units / s.qty; // weighed sweets are sold by the bag: 1 kg = two 500 g bags, but never half a bag
    if (!Number.isInteger(n) || n > s.n) continue;
    const r = await env.DB.prepare(
      `UPDATE door_items SET status = 'held', order_id = ?4, held_at = datetime('now')
       WHERE id IN (SELECT id FROM door_items WHERE ${sale} AND qty = ?5 ORDER BY best_before, id LIMIT ?6)
         AND (SELECT COUNT(*) FROM door_items WHERE ${sale} AND qty = ?5) >= ?6`,
    ).bind(pointId, productId, v, orderId, s.qty, n).run();
    if (r.meta.changes === n) return true;
  }
  return false;
}
/** The order was not paid: what it held is for sale again. */
export const releaseDoors = (env: Env, orderId: string) =>
  env.DB.prepare(`UPDATE door_items SET status = 'for_sale', order_id = NULL, held_at = NULL WHERE order_id = ? AND status = 'held' AND baked_for_order = 0`).bind(orderId).run();

export type StockRow = { point_id: string; product_id: string; variant: Variant; qty: number; best_before: string | null; doors: number; pack: number | null };
/** One row per product and fridge. A line is served from doors or from counted stock, never half and half, so the larger one counts. */
export function mergeStock(counted: StockRow[], doors: StockRow[]): StockRow[] {
  const key = (r: StockRow) => `${r.point_id}|${r.product_id}|${r.variant}`;
  const out = new Map(counted.map((r) => [key(r), { ...r, doors: 0, pack: null } as StockRow]));
  for (const d of doors) { // oldest first
    const cur = out.get(key(d));
    if (!cur) out.set(key(d), { ...d, pack: d.variant === "kg" ? d.pack : null });
    else if (!cur.doors) out.set(key(d), { ...cur, qty: d.variant === "kg" ? cur.qty : Math.max(cur.qty, d.qty), doors: d.doors, best_before: d.best_before ?? cur.best_before });
  }
  return [...out.values()];
}
/** What customers can buy in the open fridges now. Expired items and hidden products drop out. */
export async function stockRows(env: Env, pointId?: string) {
  const listed = (t: string) => `JOIN points pt ON pt.id = ${t}.point_id AND pt.active = 1
    JOIN products p ON p.id = ${t}.product_id AND p.active = 1 AND p.review_status = 'approved' JOIN suppliers s ON s.id = p.supplier_id AND s.status = 'approved'
    WHERE ${FRESH.replaceAll("best_before", `${t}.best_before`)}${pointId ? ` AND ${t}.point_id = ?` : ""}`;
  const all = (sql: string) => env.DB.prepare(sql).bind(...(pointId ? [pointId] : [])).all<StockRow>();
  const [counted, doors] = await Promise.all([
    all(`SELECT st.point_id, st.product_id, st.variant, st.qty, st.best_before FROM point_stock st ${listed("st")} AND st.qty > 0`),
    all(`SELECT d.point_id, d.product_id, d.variant, SUM(d.qty) AS qty, MIN(d.best_before) AS best_before, COUNT(*) AS doors, d.qty AS pack
      FROM door_items d ${listed("d")} AND d.status = 'for_sale' GROUP BY d.point_id, d.product_id, d.variant, d.qty ORDER BY best_before`),
  ]);
  return mergeStock(counted.results, doors.results);
}

// ── Orders and their doors ──
/** Lines that are completely behind doors need nothing more from the baker. */
export async function markDelivered(env: Env, orderId: string) {
  await env.DB.batch([
    env.DB.prepare(`UPDATE order_items SET supplier_status = 'handed_over' WHERE order_id = ?1 AND supplier_status NOT IN ('handed_over', 'rejected')
      AND EXISTS (SELECT 1 FROM door_items d WHERE d.order_id = ?1 AND d.product_id = order_items.product_id AND d.variant = order_items.variant AND d.status IN ${BEHIND})
      AND NOT EXISTS (SELECT 1 FROM (${WAITING}) w WHERE w.order_id = ?1 AND w.product_id = order_items.product_id AND w.variant = order_items.variant)`).bind(orderId),
    env.DB.prepare(`UPDATE order_suborders SET status = 'handed_over', accepted_at = COALESCE(accepted_at, datetime('now')), ready_at = COALESCE(ready_at, datetime('now')), updated_at = datetime('now')
      WHERE order_id = ?1 AND status NOT IN ('handed_over', 'rejected')
        AND NOT EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = ?1 AND i.supplier_id = order_suborders.supplier_id AND i.supplier_status NOT IN ('handed_over', 'rejected'))`).bind(orderId),
  ]);
}

/** Keeps the order's door numbers and "ready" in step with the doors. True when this call made the order ready. */
export async function syncOrder(env: Env, orderId: string) {
  const [left, doors] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM (${WAITING}) WHERE order_id = ?`).bind(orderId).first<{ n: number }>(),
    env.DB.prepare(`SELECT c.label FROM door_items d JOIN compartments c ON c.id = d.compartment_id WHERE d.order_id = ?1 AND d.status IN ('held', 'opened')
      UNION SELECT c.label FROM locker_assignments a JOIN compartments c ON c.id = a.compartment_id WHERE a.order_id = ?1 AND a.status IN ('loaded', 'opened') ORDER BY 1`).bind(orderId).all<{ label: string }>(),
  ]);
  const cell = doors.results.map((d) => d.label).join(", ") || null;
  await env.DB.prepare(`UPDATE orders SET cell = ?, updated_at = datetime('now') WHERE id = ? AND status IN ('paid', 'preparing', 'ready')`).bind(cell, orderId).run();
  if (left?.n || !cell) return false;
  return (await env.DB.prepare(`UPDATE orders SET status = 'ready', updated_at = datetime('now') WHERE id = ? AND status IN ('paid', 'preparing')`).bind(orderId).run()).meta.changes > 0;
}

type Ctx = { user_tg_id: number; point_id: string; point_name: string; lang: string | null; cell: string | null };
const contextOf = (env: Env, orderId: string) =>
  env.DB.prepare(`SELECT o.user_tg_id, o.point_id, o.cell, p.name AS point_name, u.lang FROM orders o JOIN points p ON p.id = o.point_id JOIN users u ON u.tg_id = o.user_tg_id WHERE o.id = ?`).bind(orderId).first<Ctx>();
const qrButton = (env: Env, ru: boolean) => [[{ text: ru ? "🔳 Открыть QR-код" : "🔳 QR kodni ochish", web_app: { url: `${env.SITE_ORIGIN}/app/?s=orders` } }]];

/** Everything of the order is in the fridge: tell the customer which doors and the code. */
export async function tellReady(env: Env, orderId: string) {
  const o = await contextOf(env, orderId);
  if (!o) return;
  const ru = o.lang === "ru", pin = (await renewCode(env, orderId, o.point_id)).pin ?? "—";
  const point = nameIn(o.point_name, ru ? "ru" : "uz", o.point_id);
  await sendMessage(env, o.user_tg_id, ru
    ? `📦 Заказ #${orderId} в холодильнике: ${point}, дверца <b>${o.cell}</b>.\nПокажите QR-код считывателю или введите код <b>${pin}</b>.`
    : `📦 Buyurtma #${orderId} muzlatgichda: ${point}, eshik <b>${o.cell}</b>.\nQR kodni o'quvchiga ko'rsating yoki <b>${pin}</b> kodini kiriting.`, qrButton(env, ru));
}

/** A customer's door closed. The order is collected once no door of it is open, full or still to be filled. True = collected. */
export async function settlePickup(env: Env, orderId: string) {
  const d = await env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM door_items WHERE order_id = ?1 AND status = 'opened') + (SELECT COUNT(*) FROM locker_assignments WHERE order_id = ?1 AND status = 'opened') AS open,
      (SELECT COUNT(*) FROM (${WAITING}) WHERE order_id = ?1) + (SELECT COUNT(*) FROM door_items WHERE order_id = ?1 AND status IN ('held', 'loading'))
        + (SELECT COUNT(*) FROM locker_assignments WHERE order_id = ?1 AND status IN ('loading', 'loaded')) AS later`).bind(orderId).first<{ open: number; later: number }>();
  if (!d || d.open) return false; // the customer is still closing the other doors
  const o = await contextOf(env, orderId);
  if (d.later) { // the rest comes later: the same code will open its doors
    await releaseCredential(env, orderId);
    await syncOrder(env, orderId);
    if (o) await sendMessage(env, o.user_tg_id, o.lang === "ru"
      ? `✅ Часть заказа #${orderId} получена. Остальное готовится: напишем, когда положим в холодильник. Код останется прежним.`
      : `✅ Buyurtma #${orderId} ning bir qismi olindi. Qolgani tayyorlanmoqda: muzlatgichga qo'yilganda xabar beramiz. Kodingiz o'zgarmaydi.`);
    return false;
  }
  const r = await env.DB.batch([
    env.DB.prepare(`UPDATE orders SET status = 'picked_up', picked_up_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND status IN ('paid', 'preparing', 'ready')`).bind(orderId),
    env.DB.prepare(`UPDATE order_items SET supplier_status = 'handed_over' WHERE order_id = ? AND supplier_status != 'rejected' AND EXISTS (SELECT 1 FROM orders WHERE id = order_items.order_id AND status = 'picked_up')`).bind(orderId),
  ]);
  if (!r[0].meta.changes) return false; // refunded while the door was open
  if (o) await sendMessage(env, o.user_tg_id, `✅ Buyurtma #${orderId} olindi. Yoqimli ishtaha! 🍰\nЗаказ #${orderId} получен. Приятного аппетита!`);
  return true;
}

// ── Doors opening and closing ──
/** The customer's code was accepted: every full door of the order opens (again, if a new code was issued because one got stuck). */
export async function openItems(env: Env, orderId: string) {
  const { results } = await env.DB.prepare(`UPDATE door_items SET status = 'opened', opened_at = COALESCE(opened_at, datetime('now')) WHERE order_id = ? AND status IN ('held', 'opened') RETURNING compartment_id`)
    .bind(orderId).all<{ compartment_id: string }>();
  return results.map((r) => r.compartment_id);
}
const freeDoor = (env: Env, compartmentId: string) => env.DB.prepare(`UPDATE compartments SET state = 'free', door = 'closed', updated_at = datetime('now') WHERE id = ?`).bind(compartmentId);
/** One door is sold as a whole: a cake, one slice, or a weighed bag. Three slices behind one door can't be sold one by one. */
const sellable = (v: Variant, qty: number) => v === "kg" || qty === 1;
const finish = (env: Env, id: number, status: "collected" | "removed" | "cancelled") => env.DB.prepare(`UPDATE door_items SET status = ?, done_at = datetime('now') WHERE id = ?`).bind(status, id);

type Item = { id: number; compartment_id: string; status: string; order_id: string | null; product_id: string; variant: Variant; qty: number };
/** A door with an item closed. What that means depends on who opened it. Null = no item was being moved there. */
export async function closeItem(env: Env, compartmentId: string, by: string): Promise<Record<string, unknown> | null> {
  const d = await env.DB.prepare(`SELECT id, compartment_id, status, order_id, product_id, variant, qty FROM door_items WHERE compartment_id = ? AND status IN ('loading', 'opened', 'removing')`).bind(compartmentId).first<Item>();
  if (!d) return null;
  if (d.status === "opened") {
    await env.DB.batch([finish(env, d.id, "collected"), freeDoor(env, compartmentId)]);
    return (await settlePickup(env, d.order_id!)) ? { item: d.id, collected: d.order_id } : { item: d.id, partly: d.order_id };
  }
  if (d.status === "removing") {
    await env.DB.batch([finish(env, d.id, "removed"), freeDoor(env, compartmentId)]);
    return { item: d.id, removed: true };
  }
  // Loading: the order may have been refunded while the door was open; then the item goes on sale instead.
  const live = d.order_id ? await env.DB.prepare(`SELECT 1 FROM (${WAITING}) WHERE order_id = ? AND product_id = ? AND variant = ?`).bind(d.order_id, d.product_id, d.variant).first() : null;
  const status = live ? "held" : sellable(d.variant, d.qty) ? "for_sale" : "take_out";
  await env.DB.batch([
    env.DB.prepare(`UPDATE door_items SET status = ?, order_id = ?, baked_for_order = ?, loaded_at = datetime('now'), loaded_by = ? WHERE id = ? AND status = 'loading'`)
      .bind(status, status === "for_sale" ? null : d.order_id, live ? 1 : 0, by, d.id),
    env.DB.prepare(`UPDATE compartments SET state = 'loaded', door = 'closed', updated_at = datetime('now') WHERE id = ?`).bind(compartmentId),
  ]);
  if (!live) return { item: d.id, forSale: status === "for_sale" };
  await markDelivered(env, d.order_id!);
  await env.DB.prepare(`UPDATE orders SET status = 'preparing', updated_at = datetime('now') WHERE id = ? AND status = 'paid'`).bind(d.order_id).run();
  const told = await syncOrder(env, d.order_id!); // false while another part of the order is still missing
  if (told) await tellReady(env, d.order_id!);
  return { item: d.id, loaded: d.order_id, told };
}

/** The baker changed their mind: loading stops and the door is free, or an item about to be taken out stays. */
export async function cancelItem(env: Env, id: number) {
  const d = await env.DB.prepare(`SELECT id, compartment_id, status, order_id, product_id, variant, qty FROM door_items WHERE id = ? AND status IN ('loading', 'removing')`).bind(id).first<Item>();
  if (!d) return false;
  if (d.status === "loading") await env.DB.batch([finish(env, id, "cancelled"), freeDoor(env, d.compartment_id)]);
  else await env.DB.prepare(`UPDATE door_items SET status = CASE WHEN order_id IS NULL AND ${FRESH} THEN 'for_sale' ELSE 'take_out' END WHERE id = ?`).bind(id).run(); // refunded items keep their order number
  return true;
}

/**
 * Part of an order was refunded before it was collected. Its items go back on sale, or wait for the bakery to take them out.
 * Returns the doors, for the message to the bakery. A bag with several slices leaves the order only when all of it is refunded.
 */
export async function refundItems(env: Env, orderId: string, lines: { productId: string; variant: Variant; units: number }[], resell: boolean) {
  const doors: string[] = [];
  for (const l of lines) {
    const { results } = await env.DB.prepare(`SELECT d.id, d.qty, d.status, c.label FROM door_items d JOIN compartments c ON c.id = d.compartment_id
      WHERE d.order_id = ? AND d.product_id = ? AND d.variant = ? AND d.status IN ('held', 'loading') ORDER BY d.status = 'loading' DESC, d.id DESC`)
      .bind(orderId, l.productId, l.variant).all<{ id: number; qty: number; status: string; label: string }>();
    let units = l.units;
    for (const d of results) {
      if (d.qty > units) continue;
      units -= d.qty;
      if (d.status === "loading") continue; // closeItem() decides when that door closes
      await env.DB.prepare(resell && sellable(l.variant, d.qty)
        ? `UPDATE door_items SET status = 'for_sale', order_id = NULL, baked_for_order = 0, expiry_notified = 0 WHERE id = ?`
        : `UPDATE door_items SET status = 'take_out' WHERE id = ?`).bind(d.id).run();
      doors.push(d.label);
    }
  }
  return doors;
}

/** Part of an order was refused or refunded: what is left of it may already be complete. */
export async function recheckOrder(env: Env, orderId: string) {
  const d = await env.DB.prepare(`SELECT (SELECT COUNT(*) FROM (${WAITING}) WHERE order_id = ?1) AS waiting,
      SUM(CASE WHEN status IN ('held', 'opened') THEN 1 ELSE 0 END) AS inside, SUM(CASE WHEN status = 'collected' THEN 1 ELSE 0 END) AS taken FROM door_items WHERE order_id = ?1`)
    .bind(orderId).first<{ waiting: number; inside: number | null; taken: number | null }>();
  if (d?.inside) { if (await syncOrder(env, orderId)) await tellReady(env, orderId); }
  else if (d?.taken && !d.waiting) await settlePickup(env, orderId);
}

// ── Loading and emptying doors ──
/** Free doors at a fridge that nobody is counting on: not needed by paid orders due by tomorrow, not booked by other bakeries for today. */
export async function doorsForSale(env: Env, pointId: string, supplierId: string, today: string, tomorrow: string) {
  const r = await env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM compartments WHERE point_id = ?1 AND state = 'free') AS free,
      (SELECT ${DOORS_NEEDED} FROM (${WAITING} AND point_id = ?1 AND due <= ?4)) AS orders,
      (SELECT COALESCE(SUM(MAX(0, b.cells - (SELECT COUNT(*) FROM door_items d WHERE d.point_id = ?1 AND d.supplier_id = b.supplier_id AND d.status NOT IN ('collected', 'removed', 'cancelled')))), 0)
         FROM (SELECT supplier_id, SUM(cells) AS cells FROM bookings WHERE point_id = ?1 AND day = ?3 AND status = 'booked' AND supplier_id != ?2 GROUP BY supplier_id) b) AS booked`)
    .bind(pointId, supplierId, today, tomorrow).first<{ free: number; orders: number; booked: number }>();
  return { free: r?.free ?? 0, forSale: Math.max(0, (r?.free ?? 0) - (r?.orders ?? 0) - (r?.booked ?? 0)) };
}

export type NewItem = { pointId: string; supplierId: string; productId: string; variant: Variant; qty: number; bestBefore: string | null; orderId: string | null; big: boolean; by: string };
/** Reserve a free door for one item (big cakes get the large doors first, small things leave them free). Null = no free door. */
export async function takeDoor(env: Env, i: NewItem) {
  const c = await env.DB.prepare(
    `UPDATE compartments SET state = 'reserved', updated_at = datetime('now')
     WHERE id = (SELECT id FROM compartments WHERE point_id = ? AND state = 'free' ORDER BY (size = 'L') ${i.big ? "DESC" : "ASC"}, label LIMIT 1) AND state = 'free' RETURNING id, label`,
  ).bind(i.pointId).first<{ id: string; label: string }>();
  if (!c) return null;
  try {
    const r = await env.DB.prepare(`INSERT INTO door_items (point_id, compartment_id, supplier_id, product_id, variant, qty, best_before, status, order_id, baked_for_order, loaded_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'loading', ?, ?, ?) RETURNING id`)
      .bind(i.pointId, c.id, i.supplierId, i.productId, i.variant, i.qty, i.bestBefore, i.orderId, i.orderId ? 1 : 0, i.by).first<{ id: number }>();
    return { id: r!.id, compartmentId: c.id, label: c.label };
  } catch (e) {
    await freeDoor(env, c.id).run(); // never leave a door blocked without an item
    throw e;
  }
}
/** Start taking an item out. False if it was sold a moment ago. */
export async function startRemoving(env: Env, id: number, by: string) {
  return (await env.DB.prepare(`UPDATE door_items SET status = 'removing', opened_at = datetime('now'), close_alerted = 0, loaded_by = ? WHERE id = ? AND status IN ('for_sale', 'take_out')`).bind(by, id).run()).meta.changes > 0;
}
