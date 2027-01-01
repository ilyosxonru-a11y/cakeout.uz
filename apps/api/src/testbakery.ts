// Test site only (testPlay in env.ts): the sample bakery "Tort Studio", which any tester can run from the bakery app.
// Made-up customers order from it, collect, rate and buy from its doors through the same functions as real orders;
// SAMPLE only fills in the past week and what a bakery has lying around in the morning. Never on production.
import { placeOrder } from "./checkout";
import { closeItem, openItems, WAITING } from "./doors";
import { testPlay, type Env } from "./env";
import { onPaid } from "./orders";
import { decideReview } from "./review";
import { hit } from "./security";

export const TEST_BAKERY = "test-tort-studio";
const FIRST = 9_100_000_000_001; // made-up people: no Telegram account has such an id, so no message is ever sent to them
const NAMES = ["Aziz", "Barno", "Dilshod", "Gulnora", "Jasur", "Kamola", "Laylo", "Nilufar", "Otabek", "Sherzod", "Umida", "Zafar"];
const MADE_UP = `user_tg_id BETWEEN ${FIRST} AND ${FIRST + NAMES.length - 1}`;
const TODAY = `date('now', '+5 hours')`, S = `'${TEST_BAKERY}'`, NOW = `datetime('now')`;

/**
 * The week's made-up orders, always the same for the same day, so running this again adds only what is new.
 * past: bought from a door and collected, 4–8 a day. open: to bake (accepted) or to bring (ready) for tomorrow.
 */
const PLAN = `WITH RECURSIVE k(k) AS (SELECT 0 UNION ALL SELECT k + 1 FROM k WHERE k < 12), d(ago) AS (SELECT 0 UNION ALL SELECT ago + 1 FROM d WHERE ago < 7),
  p AS (SELECT id, price, name, preorder, json_extract(composition, '$.weightG') AS g, ROW_NUMBER() OVER (PARTITION BY preorder ORDER BY id) - 1 AS r, COUNT(*) OVER (PARTITION BY preorder) AS n
    FROM products WHERE supplier_id = ${S} AND active = 1 AND review_status = 'approved' AND sell_whole = 1),
  f AS (SELECT id, ROW_NUMBER() OVER (ORDER BY id) - 1 AS r, COUNT(*) OVER () AS n FROM points WHERE region_id = 'tashkent' AND active = 1),
  h AS (SELECT k, k >= 8 AS open, date(${TODAY}, '-' || ago || ' days') AS day, CAST(julianday(${TODAY}, '-' || ago || ' days') AS INTEGER) AS j FROM d JOIN k
    WHERE (k < 8 AND k < 4 + CAST(julianday(${TODAY}, '-' || ago || ' days') AS INTEGER) * 3 % 5) OR (k >= 8 AND ago = 0)),
  o AS (SELECT 'T' || replace(replace(substr(replace(h.day, '-', ''), 3), '0', 'X'), '1', 'Y') || substr('ABCDEFGHPQRST', h.k + 1, 1) AS id, h.open, h.k, ${FIRST} + (h.j * 5 + h.k * 3) % ${NAMES.length} AS user,
      f.id AS point, p.id AS product, p.name, p.price, p.g, CASE WHEN p.preorder = 0 THEN 1 + (h.j + h.k) % 2 ELSE 1 END AS qty, CASE (h.j + h.k) % 6 WHEN 0 THEN 4 ELSE 5 END AS stars,
      datetime(h.day, CASE WHEN h.open THEN '-9 hours' ELSE '+' || (5 + h.k) || ' hours' END, '+' || ((h.j * 7 + h.k * 11) % 60) || ' minutes') AS at
    FROM h JOIN p ON p.preorder = (h.open OR h.k % 3 = 0) AND p.r = (h.j * 3 + h.k) % p.n JOIN f ON f.r = (h.j + h.k) % f.n)`;
const ready = `CASE WHEN o.k >= 11 THEN 'ready' ELSE 'accepted' END`;
const SAMPLE = [
  `INSERT OR IGNORE INTO users (tg_id, first_name) SELECT ${FIRST} + key, value FROM json_each('${JSON.stringify(NAMES)}')`,
  // Nobody came for what testers brought, or nobody brought it in time: made-up customers get their cakes anyway.
  `UPDATE door_items SET status = 'collected', done_at = ${NOW} WHERE status = 'held' AND loaded_at < datetime('now', '-15 minutes') AND order_id IN (SELECT id FROM orders WHERE ${MADE_UP})`,
  `UPDATE compartments SET state = 'free', updated_at = ${NOW} WHERE state = 'loaded' AND id IN (SELECT d.compartment_id FROM door_items d JOIN orders o ON o.id = d.order_id WHERE d.status = 'collected' AND o.${MADE_UP})
    AND NOT EXISTS (SELECT 1 FROM door_items d WHERE d.compartment_id = compartments.id AND d.status NOT IN ('collected', 'removed', 'cancelled')) AND NOT EXISTS (SELECT 1 FROM locker_assignments a WHERE a.compartment_id = compartments.id AND a.status IN ('loading', 'loaded', 'opened'))`,
  `UPDATE orders SET status = 'picked_up', cell = NULL, picked_up_at = ${NOW}, updated_at = ${NOW} WHERE ${MADE_UP} AND status IN ('paid', 'preparing', 'ready') AND (due_date < ${TODAY} OR status = 'ready')
    AND NOT EXISTS (SELECT 1 FROM door_items d WHERE d.order_id = orders.id AND d.status IN ('loading', 'held', 'opened'))`,
  `UPDATE order_items SET supplier_status = 'handed_over' WHERE supplier_id = ${S} AND supplier_status NOT IN ('handed_over', 'rejected') AND order_id IN (SELECT id FROM orders WHERE ${MADE_UP} AND status = 'picked_up')`,
  `UPDATE order_suborders SET status = 'handed_over' WHERE supplier_id = ${S} AND status NOT IN ('handed_over', 'rejected') AND order_id IN (SELECT id FROM orders WHERE ${MADE_UP} AND status = 'picked_up')`,
  // The week and tomorrow's work
  `${PLAN} INSERT OR IGNORE INTO orders (id, user_tg_id, point_id, status, pay_method, total, pickup_code, demo_paid, created_at, paid_at, updated_at, picked_up_at, due_date, rating)
    SELECT id, user, point, CASE WHEN open THEN 'preparing' ELSE 'picked_up' END, 'click', price * qty, '', 1, at, at, at, CASE WHEN open THEN NULL ELSE datetime(at, '+25 minutes') END, date(at, '+5 hours', CASE WHEN open THEN '+2 days' ELSE '+0 days' END), CASE WHEN open THEN NULL ELSE stars END
    FROM o WHERE at < datetime('now', '-25 minutes')`,
  `${PLAN} INSERT OR IGNORE INTO order_items (order_id, product_id, variant, supplier_id, qty, price, unit_weight_g, name, supplier_status, from_door)
    SELECT o.id, o.product, 'whole', ${S}, o.qty, o.price, o.g, o.name, CASE WHEN o.open THEN ${ready} ELSE 'handed_over' END, 1 - o.open FROM o JOIN orders t ON t.id = o.id WHERE NOT EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id)`,
  `INSERT OR IGNORE INTO order_suborders (order_id, supplier_id, status, subtotal, created_at, accepted_at) SELECT o.id, ${S}, i.supplier_status, o.total, o.paid_at, o.paid_at FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.id GLOB 'T???????' AND o.${MADE_UP}`,
  `INSERT OR IGNORE INTO order_splits (order_id, supplier_id, party_type, party_id, amount, created_at)
    SELECT o.id, ${S}, t.value, CASE t.value WHEN 'platform' THEN 'cakeout' WHEN 'point_owner' THEN o.point_id ELSE ${S} END, CASE t.value WHEN 'supplier' THEN o.total - 2 * CAST(ROUND(o.total / 100.0) AS INTEGER) ELSE CAST(ROUND(o.total / 100.0) AS INTEGER) END, o.paid_at
    FROM orders o JOIN json_each('["platform", "point_owner", "supplier"]') t WHERE o.id GLOB 'T???????' AND o.${MADE_UP} AND NOT EXISTS (SELECT 1 FROM order_splits x WHERE x.order_id = o.id)`,
  `INSERT OR IGNORE INTO reviews (product_id, user_tg_id, order_id, rating, created_at) SELECT i.product_id, o.user_tg_id, o.id, o.rating, o.picked_up_at FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.id GLOB 'T???????' AND o.${MADE_UP} AND o.rating IS NOT NULL`,
  // Yesterday's load: in two fridges some slices are left and some were sold (that is what "refill" suggests); one item has expired.
  ...["for_sale", "collected"].map((status) => `INSERT INTO door_items (point_id, compartment_id, supplier_id, product_id, variant, qty, best_before, status, loaded_by, created_at, loaded_at, done_at)
    SELECT c.point_id, c.id, ${S}, p.id, p.variant, 1, datetime('now', '+' || (18 + c.r * 4) || ' hours'), '${status}', 'system:sample', datetime(${TODAY}, '-20 hours'), datetime(${TODAY}, '-20 hours'), ${status === "for_sale" ? "NULL" : `datetime(${TODAY}, '-12 hours')`}
    FROM (SELECT id, point_id, ROW_NUMBER() OVER (PARTITION BY point_id ORDER BY label DESC) AS r FROM compartments WHERE ${status === "for_sale" ? "state = 'free' AND " : ""}point_id IN ('tsh-chilonzor', 'tsh-yunusobod')) c
    JOIN (SELECT id, CASE WHEN preorder = 1 THEN 'portion' ELSE 'whole' END AS variant, ROW_NUMBER() OVER (ORDER BY preorder, id) - 1 AS r, COUNT(*) OVER () AS n FROM products
      WHERE supplier_id = ${S} AND active = 1 AND review_status = 'approved' AND (preorder = 0 OR sell_portion = 1)) p ON p.r = (c.r + (c.point_id = 'tsh-yunusobod') * 2) % p.n
    WHERE c.r <= 3 AND NOT EXISTS (SELECT 1 FROM door_items x WHERE x.supplier_id = ${S} AND x.point_id = c.point_id AND ${status === "for_sale" ? `x.status IN ('loading', 'for_sale', 'take_out', 'removing')` : `x.baked_for_order = 0 AND x.status IN ('collected', 'removed') AND date(x.loaded_at, '+5 hours') >= date(${TODAY}, '-1 day')`})`),
  `INSERT INTO door_items (point_id, compartment_id, supplier_id, product_id, variant, qty, best_before, status, expiry_notified, loaded_by, created_at, loaded_at)
    SELECT c.point_id, c.id, ${S}, p.id, 'whole', 1, datetime('now', '-2 hours'), 'take_out', 2, 'system:sample', datetime('now', '-3 days'), datetime('now', '-3 days')
    FROM (SELECT id, point_id FROM compartments WHERE point_id = 'tsh-amir' AND state = 'free' ORDER BY label DESC LIMIT 1) c JOIN (SELECT id FROM products WHERE supplier_id = ${S} AND preorder = 0 ORDER BY id DESC LIMIT 1) p
    WHERE NOT EXISTS (SELECT 1 FROM door_items x WHERE x.supplier_id = ${S} AND (x.status = 'take_out' OR (x.status = 'removed' AND x.done_at > datetime('now', '-12 hours'))))`,
  `UPDATE compartments SET state = 'loaded', updated_at = ${NOW} WHERE state = 'free' AND id IN (SELECT compartment_id FROM door_items WHERE supplier_id = ${S} AND status IN ('for_sale', 'take_out'))`,
];

const SEEN = "test_bakery_seen";
/** Someone had the bakery app open in the last 15 minutes: its orders wait for them instead of being baked by themselves. */
export const bakeryInUse = async (env: Env) =>
  (await env.DB.prepare(`SELECT 1 FROM settings WHERE key = ? AND value > datetime('now', '-15 minutes')`).bind(SEEN).first()) ? TEST_BAKERY : null;

/** Hourly and when a tester joins: last week's sales, tomorrow's work, items behind doors. A bakery that a tester left closed opens again. */
export async function fillTestBakery(env: Env) {
  if (!testPlay(env)) return;
  await env.DB.batch([...SAMPLE, `UPDATE suppliers SET closed = 0 WHERE id = ${S} AND NOT EXISTS (SELECT 1 FROM settings WHERE key = '${SEEN}' AND value > datetime('now', '-1 hour'))`].map((q) => env.DB.prepare(q)));
}

export async function joinTestBakery(env: Env, tgId: number) {
  await fillTestBakery(env);
  await env.DB.prepare(`INSERT INTO user_roles (tg_id, role, supplier_id) SELECT ?1, 'supplier_staff', ${S} WHERE NOT EXISTS (SELECT 1 FROM user_roles WHERE tg_id = ?1 AND role = 'supplier_staff' AND supplier_id = ${S})`).bind(tgId).run();
}
export const leaveTestBakery = (env: Env, tgId: number) => env.DB.prepare(`DELETE FROM user_roles WHERE tg_id = ? AND role = 'supplier_staff' AND supplier_id = ${S}`).bind(tgId).run();

/**
 * The bakery app calls this every few seconds while a tester looks at it. At most one thing happens per call; the answer names it.
 * "ordering": an order was placed and the next call pays it (two calls, because one request may ask the database only 50 things).
 */
export async function playBakery(env: Env): Promise<"approved" | "ordering" | "ordered" | "collected" | "sold" | null> {
  await env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('${SEEN}', ${NOW}) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.value WHERE value < datetime('now', '-1 minute')`).run();
  const s = await env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM (${WAITING} AND supplier_id = ${S}) WHERE supplier_status = 'new') AS fresh, (SELECT COUNT(*) FROM (${WAITING} AND supplier_id = ${S})) AS waiting,
      (SELECT id FROM products WHERE supplier_id = ${S} AND review_status = 'pending' AND submitted_at < datetime('now', '-20 seconds') LIMIT 1) AS review,
      (SELECT id FROM orders WHERE ${MADE_UP} AND status = 'awaiting_payment' ORDER BY created_at LIMIT 1) AS unpaid,
      (SELECT o.id FROM orders o WHERE o.${MADE_UP} AND o.status = 'ready' AND EXISTS (SELECT 1 FROM door_items d WHERE d.order_id = o.id AND d.status = 'held')
         AND NOT EXISTS (SELECT 1 FROM door_items d WHERE d.order_id = o.id AND MAX(d.loaded_at, COALESCE(d.held_at, '')) > datetime('now', '-50 seconds')) LIMIT 1) AS collect`)
    .first<{ fresh: number; waiting: number; review: string | null; unpaid: string | null; collect: string | null }>();
  if (!s) return null;
  if (s.review) return (await decideReview(env, s.review, true, "")) ? "approved" : null;
  if (s.unpaid) { // pays the same way as everybody else
    await env.DB.prepare(`UPDATE orders SET demo_paid = 1 WHERE id = ?`).bind(s.unpaid).run();
    await onPaid(env, s.unpaid, `demo_${s.unpaid}`);
    return (await env.DB.prepare(`SELECT 1 FROM order_items WHERE order_id = ? AND from_door = 1`).bind(s.unpaid).first()) ? "sold" : "ordered";
  }
  if (s.fresh < 2 && s.waiting < 12 && (await hit(env, "play:order", 1, s.fresh ? 40 : 6))) {
    const p = await env.DB.prepare(`SELECT p.id AS product, pt.id AS point FROM products p JOIN points pt ON pt.region_id = 'tashkent' AND pt.active = 1 WHERE p.supplier_id = ${S} AND p.active = 1 AND p.review_status = 'approved' AND p.preorder = 1 AND p.sell_whole = 1 ORDER BY random() LIMIT 1`)
      .first<{ product: string; point: string }>();
    return p && (await order(env, p.point, { productId: p.product, variant: "whole", qty: 1 })) ? "ordering" : null;
  }
  if (s.collect) {
    for (const door of await openItems(env, s.collect)) await closeItem(env, door, "system:test-play");
    const stars = Math.random() < 0.8 ? 5 : 4;
    await env.DB.batch([
      env.DB.prepare(`UPDATE orders SET rating = ? WHERE id = ? AND status = 'picked_up'`).bind(stars, s.collect),
      env.DB.prepare(`INSERT INTO reviews (product_id, user_tg_id, order_id, rating) SELECT DISTINCT i.product_id, o.user_tg_id, o.id, ? FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.id = ? AND o.status = 'picked_up'
        ON CONFLICT(product_id, user_tg_id) DO UPDATE SET order_id = excluded.order_id, rating = excluded.rating, created_at = ${NOW}`).bind(stars, s.collect),
    ]);
    return "collected";
  }
  if (await hit(env, "play:sale", 1, 180)) {
    const d = await env.DB.prepare(`SELECT point_id, product_id, variant, qty FROM door_items WHERE supplier_id = ${S} AND status = 'for_sale' AND best_before > ${NOW} AND loaded_at < datetime('now', '-1 minute') ORDER BY random() LIMIT 1`)
      .first<{ point_id: string; product_id: string; variant: "whole" | "portion" | "kg"; qty: number }>();
    if (d && (await order(env, d.point_id, { productId: d.product_id, variant: d.variant, qty: d.variant === "kg" ? d.qty / 100 : 1, now: true }))) return "ordering";
  }
  return null;
}

/** A made-up customer places an order; false if the bakery is closed or every day is full. */
const order = async (env: Env, pointId: string, item: { productId: string; variant: "whole" | "portion" | "kg"; qty: number; now?: boolean }) =>
  !("error" in (await placeOrder(env, FIRST + Math.floor(Math.random() * NAMES.length), { pointId, payMethod: "click", items: [item] })));
