// Placing an order. Prices, weights and availability come from the database, never from the client.
// What is in the fridge is held for 30 minutes; what has to be baked needs a day on which every baker can have it ready.
import { tashkentDay } from "./bookings";
import { holdDoors, releaseDoors } from "./doors";
import { json, newOrderId, type Env } from "./env";
import { addDays, earliestPickup, MAX_PICKUP_DAYS, validPickupDate, weekday } from "./pickup";
import { providerFor, type Method } from "./providers";
import { needsStock, putBackStock, releaseStale, stockUnits, takeStock, unitOf, VARIANTS, type SaleRow, type Variant } from "./sales";

/** now = a cake that is normally baked to order, but one stands ready behind a door: take that one. */
export type NewOrder = { pointId: string; payMethod: Method; phone?: string; pickupDate?: string; items: { productId: string; variant?: Variant; qty: number; now?: boolean }[] };
export type Refusal = { error: string; status: 400 | 409 } & Record<string, unknown>;
type Product = SaleRow & { name: string; supplier_id: string; daily_limit: number | null; regions: string; cutoff_hour: number; closed: number; days_off: string };

const SELLABLE = `SELECT p.*, s.regions, s.cutoff_hour, s.closed, s.days_off FROM products p JOIN suppliers s ON s.id = p.supplier_id
  WHERE p.active = 1 AND p.review_status = 'approved' AND s.status = 'approved' AND s.payout_method IS NOT NULL`;
const sellable = async (env: Env, ids: string[]) =>
  (await env.DB.prepare(`${SELLABLE} AND p.id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all<Product>()).results;

// ── Days for cakes baked to order ──
type Baked = { p: Product; qty: number };
/** Whole cakes to bake per product and day, in all orders that are not cancelled. `upTo`: only orders created before (and including) this one. */
async function baking(env: Env, ids: string[], from: string, to: string, upTo?: string) {
  const { results } = await env.DB.prepare(
    `SELECT i.product_id, o.due_date AS day, SUM(i.qty - i.refunded_qty) AS n FROM orders o JOIN order_items i ON i.order_id = o.id
     WHERE o.due_date BETWEEN ? AND ? AND o.status NOT IN ('cancelled', 'refunded') AND i.variant = 'whole' AND i.reserved = 0 AND i.from_door = 0 AND i.supplier_status != 'rejected'
       AND i.product_id IN (${ids.map(() => "?").join(",")})${upTo ? " AND o.rowid <= (SELECT rowid FROM orders WHERE id = ?)" : ""} GROUP BY 1, 2`,
  ).bind(from, to, ...ids, ...(upTo ? [upTo] : [])).all<{ product_id: string; day: string; n: number }>();
  return new Map(results.map((r) => [`${r.product_id}|${r.day}`, r.n]));
}
/** The next days and whether all of these cakes can be ready: after every baker's cut-off, not on a day off, daily limit not reached. */
async function days(env: Env, baked: Baked[], now = Date.now()) {
  const earliest = earliestPickup(baked.map((b) => b.p.cutoff_hour), now), last = addDays(earliest, MAX_PICKUP_DAYS - 1);
  const off = new Set(baked.flatMap((b) => json<number[]>(b.p.days_off, [])));
  const limited = baked.filter((b) => b.p.daily_limit !== null);
  const used = limited.length ? await baking(env, limited.map((b) => b.p.id), earliest, last) : new Map<string, number>();
  return Array.from({ length: MAX_PICKUP_DAYS }, (_, i) => addDays(earliest, i)).map((day) => ({
    day, free: !off.has(weekday(day)) && limited.every((b) => (used.get(`${b.p.id}|${day}`) ?? 0) + b.qty <= b.p.daily_limit!),
  }));
}
/** For the cart: on which days can these cakes be collected? */
export async function pickupDays(env: Env, items: { productId: string; qty: number }[]) {
  const baked = (await sellable(env, items.map((i) => i.productId))).map((p) => ({ p, qty: items.find((i) => i.productId === p.id)!.qty }));
  return { days: baked.length ? await days(env, baked) : [], closed: [...new Set(baked.filter((b) => b.p.closed).map((b) => b.p.supplier_id))] };
}

export async function placeOrder(env: Env, userId: number, body: NewOrder): Promise<Refusal | { id: string; total: number }> {
  const bad = (error: string, status: 400 | 409 = 400, extra: Record<string, unknown> = {}): Refusal => ({ error, status, ...extra });
  if (!["click", "payme", "uzum"].includes(body.payMethod)) return bad("bad_pay_method");
  // Never create an order nobody can pay for (and that would hold fridge stock for nothing).
  if (!providerFor(env, body.payMethod)) return bad("payment_method_unavailable", 409);
  const items = (body.items ?? []).map((i) => ({ ...i, variant: (i.variant ?? "whole") as Variant }))
    .filter((i) => Number.isInteger(i.qty) && i.qty > 0 && i.qty <= 100 && VARIANTS.includes(i.variant));
  if (!items.length || items.length > 30) return bad("empty_cart");
  if (new Set(items.map((i) => `${i.productId}|${i.variant}`)).size < items.length) return bad("duplicate_line");
  await releaseStale(env); // unpaid orders older than 30 min give their stock back

  const point = await env.DB.prepare(`SELECT id, region_id FROM points WHERE id = ? AND active = 1`).bind(body.pointId).first<{ id: string; region_id: string }>();
  if (!point) return bad("bad_point");

  const byId = new Map((await sellable(env, [...new Set(items.map((i) => i.productId))])).map((p) => [p.id, p]));
  type Line = (typeof items)[number] & { p: Product; unit: NonNullable<ReturnType<typeof unitOf>>; from: "oven" | "door" | "stock" };
  const lines: Line[] = [];
  for (const i of items) {
    const p = byId.get(i.productId);
    if (!p) return bad(`unknown_product:${i.productId}`);
    if (!json<string[]>(p.regions, []).includes(point.region_id)) return bad(`not_at_point:${i.productId}`);
    const unit = unitOf(p, i.variant);
    if (!unit) return bad(`variant_not_sold:${i.productId}:${i.variant}`);
    lines.push({ ...i, p, unit, from: i.now || needsStock(p, i.variant) ? "door" : "oven" });
  }

  // A pickup day only makes sense when something is baked to order, and not before every baker can have it ready.
  const baked = lines.filter((l) => l.from === "oven"), pickupDate = body.pickupDate || null;
  if (pickupDate && !baked.length) return bad("pickup_day_not_needed");
  let due = tashkentDay();
  if (baked.length) {
    const closed = baked.find((l) => l.p.closed);
    if (closed) return bad(`bakery_closed:${closed.p.supplier_id}`, 409);
    const all = await days(env, baked), earliest = all[0].day;
    if (pickupDate && !validPickupDate(pickupDate, earliest)) return bad("bad_pickup_day", 400, { earliest, days: MAX_PICKUP_DAYS });
    const day = all.find((d) => d.free && (!pickupDate || d.day === pickupDate));
    if (!day) return bad(pickupDate ? "day_full" : "no_free_day", 409, { free: all.filter((d) => d.free).map((d) => d.day) });
    due = day.day;
  }

  // Hold what is in the fridge line by line; undo everything if any line is short.
  const id = newOrderId(), taken: Line[] = [];
  const undo = async () => {
    await releaseDoors(env, id);
    for (const t of taken) await putBackStock(env, point.id, t.productId, t.variant, t.qty);
  };
  try {
    for (const l of lines) {
      if (l.from === "oven" || (await holdDoors(env, point.id, l.productId, l.variant, stockUnits(l.variant, l.qty), id))) continue;
      if (needsStock(l.p, l.variant) && (await takeStock(env, point.id, l.productId, l.variant, l.qty))) { l.from = "stock"; taken.push(l); continue; }
      await undo();
      return bad(`out_of_stock:${l.productId}:${l.variant}`, 409);
    }
    const sum = (ls: Line[]) => ls.reduce((a, l) => a + l.unit.price * l.qty, 0);
    const total = sum(lines);
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO orders (id, user_tg_id, point_id, pay_method, total, pickup_code, phone, pickup_date, due_date) VALUES (?, ?, ?, ?, ?, '', ?, ?, ?)`)
        .bind(id, userId, point.id, body.payMethod, total, body.phone ?? null, pickupDate, due), // pickup codes live in pickup_credentials (hashed)
      ...lines.map((l) => env.DB.prepare(
        `INSERT INTO order_items (order_id, product_id, variant, supplier_id, qty, price, unit_weight_g, name, reserved, from_door) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(id, l.productId, l.variant, l.p.supplier_id, l.qty, l.unit.price, l.unit.weightG, l.p.name, l.from === "stock" ? 1 : 0, l.from === "door" ? 1 : 0)),
      // One suborder per supplier: its own part of the order, status and subtotal.
      ...[...new Set(lines.map((l) => l.p.supplier_id))].map((sid) => env.DB.prepare(
        `INSERT INTO order_suborders (order_id, supplier_id, subtotal) VALUES (?, ?, ?)`,
      ).bind(id, sid, sum(lines.filter((l) => l.p.supplier_id === sid)))),
    ]);
    // Two customers may have taken the last free place of a day at the same moment: the later one chooses again.
    const limited = baked.filter((l) => l.p.daily_limit !== null);
    const used = limited.length ? await baking(env, limited.map((l) => l.productId), due, due, id) : null;
    if (limited.some((l) => (used!.get(`${l.productId}|${due}`) ?? 0) > l.p.daily_limit!)) {
      await env.DB.batch(["order_items WHERE order_id", "order_suborders WHERE order_id", "orders WHERE id"].map((t) => env.DB.prepare(`DELETE FROM ${t} = ?`).bind(id)));
      await undo();
      return bad("day_full", 409, { free: (await days(env, baked)).filter((d) => d.free).map((d) => d.day) });
    }
    return { id, total };
  } catch (e) {
    await undo();
    throw e;
  }
}
