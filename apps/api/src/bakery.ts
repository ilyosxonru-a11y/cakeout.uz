// Everything the bakery app (apps/web/baker) asks for: today's work, its fridges, loading them door by door, sales, settings.
import { tashkentDay } from "./bookings";
import { cancelItem, closeItem, DOORS_NEEDED, doorsForSale, startRemoving, takeDoor, WAITING } from "./doors";
import { isTestSite, json, type Env } from "./env";
import { FRESH, MAX_SHELF_HOURS, sqlUtcIn, toSqlUtc } from "./freshness";
import { alertOps, issueOpen } from "./locker";
import { lineText, orderButtons, setSupplierStatus } from "./orders";
import { needsStock, unitOf, type SaleRow, type Variant } from "./sales";
import { safeEqual } from "./auth";
import { blocked, hit } from "./security";
import { bakeryChats } from "./staff";
import { esc, sendMessage } from "./telegram";

type L = { uz?: string; ru?: string; en?: string };
const LIVE = `('paid', 'preparing', 'ready')`;
const named = <T extends Record<string, unknown>>(rows: T[], ...keys: string[]) => rows.map((r) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, json(r[k] as string, null)])) }));
/** Is there a door reader that reports when a door really closes? Without one, the baker's "closed" counts. */
const SENSOR = `EXISTS (SELECT 1 FROM locker_devices v WHERE v.point_id = pt.id AND v.active = 1)`;

// ── Start screen, orders and map in one answer ──
export async function home(env: Env, sid: string, tgId: number) {
  const today = tashkentDay(), tomorrow = tashkentDay(Date.now(), 1);
  const lines = (where: string, tail: string) => env.DB.prepare(
    `SELECT o.id, o.status AS order_status, o.point_id, o.paid_at, o.picked_up_at, o.rating, COALESCE(o.due_date, o.pickup_date, date(o.created_at, '+5 hours', '+1 day')) AS due,
       i.product_id, i.variant, i.qty, i.refunded_qty, i.price, i.unit_weight_g, i.name, (SELECT photo FROM products p WHERE p.id = i.product_id) AS photo, i.supplier_status, i.from_door, COALESCE(w.units, 0) AS waiting,
       (SELECT GROUP_CONCAT(c.label, ', ') FROM door_items d JOIN compartments c ON c.id = d.compartment_id WHERE d.order_id = o.id AND d.product_id = i.product_id AND d.variant = i.variant AND d.status IN ('held', 'opened')) AS doors
     FROM order_items i JOIN orders o ON o.id = i.order_id
       LEFT JOIN (${WAITING} AND supplier_id = ?1) w ON w.order_id = o.id AND w.product_id = i.product_id AND w.variant = i.variant
     WHERE i.supplier_id = ?1 AND ${where} ${tail}`,
  ).bind(sid).all<Record<string, unknown>>();
  const [s, open, done, fridges, mine, rate] = await Promise.all([
    env.DB.prepare(`SELECT id, name, status, rating, closed, days_off, cutoff_hour, is_demo, (SELECT photo FROM products p WHERE p.supplier_id = suppliers.id AND p.photo != '' ORDER BY p.active DESC, p.created_at LIMIT 1) AS photo FROM suppliers WHERE id = ?`)
      .bind(sid).first<{ id: string; name: string; status: string; rating: number | null; closed: number; days_off: string; cutoff_hour: number; is_demo: number; photo: string | null }>(),
    lines(`o.status IN ${LIVE} AND w.units > 0`, `ORDER BY due, o.paid_at LIMIT 300`),
    lines(`o.status IN ('paid', 'preparing', 'ready', 'picked_up', 'refunded') AND w.units IS NULL`, `ORDER BY COALESCE(o.picked_up_at, o.updated_at) DESC LIMIT 60`),
    env.DB.prepare(
      `SELECT pt.id, pt.region_id AS region, pt.name, pt.address, pt.lat, pt.lng, pt.hours, pt.cells, (SELECT COUNT(*) FROM compartments c WHERE c.point_id = pt.id AND c.state = 'free') AS free
       FROM points pt JOIN suppliers s ON s.id = ? WHERE pt.active = 1 AND EXISTS (SELECT 1 FROM json_each(s.regions) r WHERE r.value = pt.region_id) ORDER BY pt.id`,
    ).bind(sid).all<Record<string, unknown> & { id: string }>(),
    env.DB.prepare(
      `SELECT d.id, d.point_id, d.product_id, d.variant, d.qty, d.status, d.best_before, d.order_id, d.loaded_by = ?2 AS mine, c.label, p.name, p.photo FROM door_items d JOIN compartments c ON c.id = d.compartment_id JOIN products p ON p.id = d.product_id
       WHERE d.supplier_id = ?1 AND d.status IN ('loading', 'for_sale', 'take_out', 'removing') ORDER BY c.label`,
    ).bind(sid, `user:${tgId}`).all<Record<string, unknown> & { point_id: string; status: string; product_id: string; variant: string }>(),
    env.DB.prepare(`SELECT (SELECT ROUND(AVG(r.rating), 1) FROM reviews r JOIN products p ON p.id = r.product_id WHERE p.supplier_id = ?1) AS rating,
       (SELECT COUNT(DISTINCT o.user_tg_id) FROM order_suborders so JOIN orders o ON o.id = so.order_id WHERE so.supplier_id = ?1 AND o.paid_at IS NOT NULL) AS customers`).bind(sid).first<{ rating: number | null; customers: number }>(),
  ]);
  if (!s) return null;
  const refill = await refills(env, sid);
  return {
    today, tomorrow,
    bakery: { id: s.id, name: s.name, status: s.status, photo: s.photo, rating: rate?.rating ?? s.rating, customers: rate?.customers ?? 0, closed: !!s.closed, daysOff: json<number[]>(s.days_off, []), cutoffHour: s.cutoff_hour, test: isTestSite(env) && !!s.is_demo },
    open: named(open.results, "name"),
    done: named(done.results, "name"),
    fridges: named(fridges.results, "name", "address").map((f) => {
      const here = refill.filter((r) => r.point_id === (f as unknown as { id: string }).id);
      return { ...f, refill: here.reduce((a, r) => a + r.n, 0), refillPhotos: here.map((r) => r.photo) };
    }),
    items: named(mine.results, "name"), // what this bakery has for sale or must take out
  };
}

/** What sold since this bakery last filled a fridge: the number it put in for sale that day, less what is still there. */
async function refills(env: Env, sid: string, pointId?: string) {
  const { results } = await env.DB.prepare(
    `SELECT l.point_id, l.product_id, l.variant, l.qty, p.photo, COUNT(*) - (SELECT COUNT(*) FROM door_items n WHERE n.point_id = l.point_id AND n.product_id = l.product_id AND n.variant = l.variant AND n.status IN ('loading', 'for_sale') AND ${FRESH.replaceAll("best_before", "n.best_before")}) AS n
     FROM door_items l JOIN (SELECT point_id, MAX(date(loaded_at, '+5 hours')) AS day FROM door_items WHERE supplier_id = ?1 AND baked_for_order = 0 AND loaded_at IS NOT NULL GROUP BY point_id) last ON last.point_id = l.point_id AND date(l.loaded_at, '+5 hours') = last.day
     JOIN products p ON p.id = l.product_id AND p.active = 1 AND p.review_status = 'approved'
     WHERE l.supplier_id = ?1 AND l.baked_for_order = 0${pointId ? " AND l.point_id = ?2" : ""} GROUP BY l.point_id, l.product_id, l.variant`,
  ).bind(...(pointId ? [sid, pointId] : [sid])).all<{ point_id: string; product_id: string; variant: Variant; qty: number; photo: string; n: number }>();
  return results.filter((r) => r.n > 0);
}

// ── One fridge: what waits for it, what is inside, what can go in ──
export async function fridge(env: Env, sid: string, pointId: string, tgId: number) {
  const today = tashkentDay(), tomorrow = tashkentDay(Date.now(), 1);
  const pt = await env.DB.prepare(
    `SELECT pt.id, pt.name, pt.address, pt.hours, pt.lat, pt.lng, pt.load_code, ${SENSOR} AS sensor, s.is_demo FROM points pt JOIN suppliers s ON s.id = ?
     WHERE pt.id = ? AND pt.active = 1 AND EXISTS (SELECT 1 FROM json_each(s.regions) r WHERE r.value = pt.region_id)`,
  ).bind(sid, pointId).first<{ id: string; name: string; address: string; hours: string; lat: number; lng: number; load_code: string | null; sensor: number; is_demo: number }>();
  if (!pt) return null;
  const [doors, room, waiting, products, refill, counted] = await Promise.all([
    env.DB.prepare(
      `SELECT c.label, c.size, c.state, d.id AS item, d.status, d.product_id, d.variant, d.qty, d.best_before, d.order_id, d.loaded_by = ?3 AS mine, p.name, p.photo
       FROM compartments c LEFT JOIN door_items d ON d.compartment_id = c.id AND d.supplier_id = ?1 AND d.status NOT IN ('collected', 'removed', 'cancelled') LEFT JOIN products p ON p.id = d.product_id
       WHERE c.point_id = ?2 ORDER BY c.label`,
    ).bind(sid, pointId, `user:${tgId}`).all<Record<string, unknown>>(),
    doorsForSale(env, pointId, sid, today, tomorrow),
    env.DB.prepare(`SELECT w.order_id, w.product_id, w.variant, w.units, w.name, w.due, w.supplier_status, p.photo FROM (${WAITING} AND point_id = ?1 AND supplier_id = ?2) w JOIN products p ON p.id = w.product_id ORDER BY w.due, w.order_id`).bind(pointId, sid).all<Record<string, unknown>>(),
    env.DB.prepare(`SELECT * FROM products WHERE supplier_id = ? AND active = 1 AND review_status = 'approved' ORDER BY created_at`).bind(sid).all<SaleRow & { name: string; photo: string; shelf_hours: number }>(),
    refills(env, sid, pointId),
    env.DB.prepare(`SELECT st.product_id, st.variant, st.qty, st.best_before, p.name, p.photo FROM point_stock st JOIN products p ON p.id = st.product_id WHERE st.point_id = ? AND p.supplier_id = ? AND st.qty > 0`).bind(pointId, sid).all<Record<string, unknown>>(),
  ]);
  return {
    id: pt.id, name: json<L>(pt.name, {}), address: json<L>(pt.address, {}), hours: pt.hours, lat: pt.lat, lng: pt.lng, sensor: !!pt.sensor,
    ...room, doors: named(doors.results, "name"), waiting: named(waiting.results, "name"),
    counted: isTestSite(env) && pt.is_demo ? [] : named(counted.results, "name"), // stock entered as a number before doors existed (the sample bakeries' endless stock isn't shown)
    products: products.results.flatMap((p) => (["whole", "portion", "kg"] as Variant[]).flatMap((v) => {
      const u = unitOf(p, v);
      if (!u) return [];
      const again = refill.find((r) => r.product_id === p.id && r.variant === v);
      return [{ id: p.id, variant: v, name: json<L>(p.name, {}), photo: p.photo, price: u.price, weightG: u.weightG, shelfHours: p.shelf_hours, baked: !needsStock(p, v), refill: again?.n ?? 0, pack: again?.qty ?? null }];
    })),
    ...(isTestSite(env) && pt.is_demo ? { testCode: pt.load_code } : {}), // test site: no sticker to scan
  };
}

// ── At the fridge ──
/** The code from the sticker proves the baker stands at this fridge. Ten wrong tries, then ten minutes' wait. */
export async function wrongCode(env: Env, pointId: string, code: string, tgId: number): Promise<string | null> {
  const key = `load-code:${tgId}`;
  if (await blocked(env, key, 10, 600)) return "too_many_attempts";
  const p = await env.DB.prepare(`SELECT load_code FROM points WHERE id = ? AND active = 1`).bind(pointId).first<{ load_code: string | null }>();
  if (p?.load_code && safeEqual(p.load_code, String(code ?? "").replace(/\D/g, ""))) return null;
  await hit(env, key, 10, 600);
  return "wrong_code";
}

export type OpenRequest = { orderId?: string | null; productId: string; variant: Variant; grams?: number; bestBefore?: string | null };
type OpenDoor = { id: number; label: string; compartmentId: string; commandId: number; bestBefore: string | null };
/** Open one free door for one item: for a waiting order, or for sale. One door at a time, so none is left open. */
export async function openDoor(env: Env, who: { sid: string; tgId: number }, pointId: string, b: OpenRequest): Promise<{ error: string; item?: unknown } | OpenDoor> {
  const by = `user:${who.tgId}`, orderId = b.orderId || null;
  const busy = await env.DB.prepare(`SELECT d.id, d.status, d.compartment_id, d.order_id, d.product_id, d.variant, d.best_before, c.label FROM door_items d JOIN compartments c ON c.id = d.compartment_id
    WHERE d.supplier_id = ? AND d.point_id = ? AND d.loaded_by = ? AND d.status IN ('loading', 'removing')`).bind(who.sid, pointId, by)
    .first<{ id: number; status: string; compartment_id: string; order_id: string | null; product_id: string; variant: string; best_before: string | null; label: string }>();
  if (busy) { // a repeated tap opens the same door again; anything else waits until it is closed
    if (busy.status !== "loading" || busy.product_id !== b.productId || busy.variant !== b.variant || busy.order_id !== orderId) return { error: "finish_first", item: { id: busy.id, label: busy.label } };
    return { id: busy.id, label: busy.label, compartmentId: busy.compartment_id, commandId: await issueOpen(env, pointId, busy.compartment_id, "loading", orderId, by), bestBefore: busy.best_before };
  }
  const p = await env.DB.prepare(
    `SELECT p.*, pt.id AS at FROM products p JOIN suppliers s ON s.id = p.supplier_id LEFT JOIN points pt ON pt.id = ? AND pt.active = 1 AND EXISTS (SELECT 1 FROM json_each(s.regions) r WHERE r.value = pt.region_id)
     WHERE p.id = ? AND p.supplier_id = ?`,
  ).bind(pointId, b.productId, who.sid).first<SaleRow & { at: string | null; review_status: string; active: number; shelf_hours: number }>();
  if (!p) return { error: "not_found" };
  if (!p.at) return { error: "bad_point" };
  let qty = 1;
  if (orderId) {
    const w = await env.DB.prepare(`${WAITING} AND order_id = ? AND product_id = ? AND variant = ? AND supplier_id = ? AND point_id = ?`).bind(orderId, b.productId, b.variant, who.sid, pointId)
      .first<{ units: number; supplier_status: string }>();
    if (!w) return { error: "not_waiting" };
    if (b.variant !== "whole") qty = w.units; // slices and sweets of one order share a door, whole cakes don't
    if (w.supplier_status === "new") await setSupplierStatus(env, orderId, who.sid, "accepted"); // bringing it is accepting it
  } else {
    if (p.review_status !== "approved" || !p.active) return { error: "not_approved" }; // nothing goes in the fridge before approval
    if (!unitOf(p, b.variant)) return { error: "variant_not_sold" };
    if (b.variant === "kg") {
      qty = b.grams ?? 0;
      if (!Number.isInteger(qty) || qty < 100 || qty > 5000 || qty % 100) return { error: "bad_pack" };
    }
    const room = await doorsForSale(env, pointId, who.sid, tashkentDay(), tashkentDay(Date.now(), 1));
    if (!room.forSale) return { error: room.free ? "doors_kept" : "no_free_door" }; // the last doors are for orders that are paid
  }
  const bestBefore = b.bestBefore ? toSqlUtc(b.bestBefore) : sqlUtcIn(p.shelf_hours || 48);
  if (!bestBefore || bestBefore <= sqlUtcIn(0) || bestBefore > sqlUtcIn(MAX_SHELF_HOURS)) return { error: "bad_best_before" };
  const grams = json<{ weightG?: number } | null>(p.composition, null)?.weightG ?? 0;
  const d = await takeDoor(env, { pointId, supplierId: who.sid, productId: b.productId, variant: b.variant, qty, bestBefore, orderId, big: b.variant === "whole" && grams >= 1000, by });
  if (!d) return { error: "no_free_door" };
  return { ...d, commandId: await issueOpen(env, pointId, d.compartmentId, "loading", orderId, by), bestBefore };
}

const ownItem = (env: Env, sid: string, id: number) => env.DB.prepare(
  `SELECT d.id, d.status, d.point_id, d.compartment_id, d.order_id, c.label, c.door, ${SENSOR} AS sensor FROM door_items d JOIN compartments c ON c.id = d.compartment_id JOIN points pt ON pt.id = d.point_id WHERE d.id = ? AND d.supplier_id = ?`,
).bind(id, sid).first<{ id: number; status: string; point_id: string; compartment_id: string; order_id: string | null; label: string; door: string; sensor: number }>();

/** The baker says the door is closed. Where a reader watches the doors, it has the last word. */
export async function closedDoor(env: Env, who: { sid: string; tgId: number }, id: number): Promise<Record<string, unknown> & { error?: string }> {
  const d = await ownItem(env, who.sid, id);
  if (!d) return { error: "not_found" };
  if (!["loading", "removing"].includes(d.status)) { // the reader was faster: tell the baker the same as below
    const o = d.status === "held" ? await env.DB.prepare(`SELECT status FROM orders WHERE id = ?`).bind(d.order_id).first<{ status: string }>() : null;
    return { ok: true, done: true, ...(o ? { loaded: d.order_id, told: o.status === "ready" } : { forSale: d.status === "for_sale", removed: d.status === "removed" }) };
  }
  if (d.sensor && d.door === "open") return { error: "door_open" };
  return { ok: true, ...(await closeItem(env, d.compartment_id, `user:${who.tgId}`)) };
}
export async function cancelDoor(env: Env, sid: string, id: number) {
  return !!(await ownItem(env, sid, id)) && cancelItem(env, id);
}
/** Open a door to take an unsold, expired or refunded item out. */
export async function takeOut(env: Env, who: { sid: string; tgId: number }, id: number): Promise<{ error: string } | OpenDoor> {
  const d = await ownItem(env, who.sid, id), by = `user:${who.tgId}`;
  if (!d) return { error: "not_found" };
  if (d.status !== "removing" && !(await startRemoving(env, id, by))) return { error: "sold" };
  return { id, label: d.label, compartmentId: d.compartment_id, commandId: await issueOpen(env, d.point_id, d.compartment_id, "loading", null, by), bestBefore: null };
}
export const fridgeOfItem = async (env: Env, sid: string, id: number) => (await ownItem(env, sid, id))?.point_id ?? null;

// ── Settings ──
export type Settings = { closed?: boolean; daysOff?: number[]; cutoffHour?: number };
/** Staff may close for the moment; days off and the last order hour are the owner's. */
export async function saveSettings(env: Env, sid: string, owner: boolean, b: Settings): Promise<string | null> {
  if ((b.daysOff !== undefined || b.cutoffHour !== undefined) && !owner) return "owner_only";
  const set: [string, unknown][] = [];
  if (b.closed !== undefined) { if (typeof b.closed !== "boolean") return "bad_value"; set.push(["closed", b.closed ? 1 : 0]); }
  if (b.daysOff !== undefined) {
    const d = Array.isArray(b.daysOff) ? [...new Set(b.daysOff)].sort() : [];
    if (!Array.isArray(b.daysOff) || d.some((x) => !Number.isInteger(x) || x < 1 || x > 7) || d.length > 6) return "bad_days";
    set.push(["days_off", JSON.stringify(d)]);
  }
  if (b.cutoffHour !== undefined) { if (!Number.isInteger(b.cutoffHour) || b.cutoffHour < 6 || b.cutoffHour > 24) return "bad_hour"; set.push(["cutoff_hour", b.cutoffHour]); }
  if (!set.length) return "nothing_to_update";
  await env.DB.prepare(`UPDATE suppliers SET ${set.map(([k]) => `${k} = ?`).join(", ")} WHERE id = ?`).bind(...set.map(([, v]) => v), sid).run();
  return null;
}

// ── Money ──
/** Sales of the last days (Tashkent), what the fees took, and what sold best. Refunds count on the day of the order. */
export async function sales(env: Env, sid: string, n = 7) {
  const from = tashkentDay(Date.now(), 1 - n);
  const [rows, best, waiting] = await Promise.all([
    env.DB.prepare(
      `SELECT date(o.paid_at, '+5 hours') AS day, SUM(CASE WHEN sp.party_type = 'supplier' THEN sp.amount ELSE 0 END) AS net, SUM(CASE WHEN sp.party_type = 'platform' THEN sp.amount ELSE 0 END) AS cakeout,
         SUM(CASE WHEN sp.party_type = 'point_owner' THEN sp.amount ELSE 0 END) AS fridge, COUNT(DISTINCT o.id) AS orders
       FROM order_splits m JOIN orders o ON o.id = m.order_id JOIN order_splits sp ON sp.order_id = m.order_id AND sp.supplier_id = m.supplier_id AND sp.status != 'cancelled'
       WHERE m.party_type = 'supplier' AND m.party_id = ? AND m.refund_id = 0 AND date(o.paid_at, '+5 hours') >= ? GROUP BY day`,
    ).bind(sid, from).all<{ day: string; net: number; cakeout: number; fridge: number; orders: number }>(),
    env.DB.prepare(
      `SELECT i.product_id, i.variant, p.name, p.photo, SUM(i.qty - i.refunded_qty) AS n, SUM((i.qty - i.refunded_qty) * i.price) AS sum FROM order_items i JOIN orders o ON o.id = i.order_id JOIN products p ON p.id = i.product_id
       WHERE i.supplier_id = ? AND i.supplier_status != 'rejected' AND i.qty > i.refunded_qty AND date(o.paid_at, '+5 hours') >= ? GROUP BY i.product_id, i.variant ORDER BY sum DESC LIMIT 5`,
    ).bind(sid, from).all<Record<string, unknown>>(),
    env.DB.prepare(`SELECT COALESCE(SUM(amount), 0) AS sum FROM order_splits WHERE party_type = 'supplier' AND party_id = ? AND status = 'pending'`).bind(sid).first<{ sum: number }>(),
  ]);
  const days = Array.from({ length: n }, (_, i) => tashkentDay(Date.now(), i + 1 - n)).map((day) => rows.results.find((r) => r.day === day) ?? { day, net: 0, cakeout: 0, fridge: 0, orders: 0 });
  const total = (k: "net" | "cakeout" | "fridge" | "orders") => days.reduce((a, d) => a + d[k], 0);
  return { days, net: total("net"), cakeout: total("cakeout"), fridge: total("fridge"), sales: total("net") + total("cakeout") + total("fridge"), orders: total("orders"), best: named(best.results, "name"), nextPayout: waiting?.sum ?? 0 };
}

// ── Nobody answers ──
export const REMIND_AFTER_MIN = 30;
/** Cron: an order without an answer for 30 minutes → the bakery hears it again; 30 minutes later CakeOut calls them. Only by day (08:00–22:00). */
export async function warnUnanswered(env: Env, night = false) {
  const hour = new Date(Date.now() + 5 * 3600_000).getUTCHours();
  if (!night && (hour < 8 || hour >= 22)) return { reminded: 0, escalated: 0 };
  const { results } = await env.DB.prepare(
    `SELECT so.order_id, so.supplier_id, so.wait_alert, o.point_id, s.name, s.phone FROM order_suborders so JOIN orders o ON o.id = so.order_id JOIN suppliers s ON s.id = so.supplier_id
     WHERE so.status = 'new' AND so.wait_alert < 2 AND o.status IN ('paid', 'preparing') AND COALESCE(so.wait_alert_at, o.paid_at) < datetime('now', ?)
       AND EXISTS (SELECT 1 FROM (${WAITING}) w WHERE w.order_id = so.order_id AND w.supplier_id = so.supplier_id) ORDER BY o.paid_at LIMIT 50`,
  ).bind(`-${REMIND_AFTER_MIN} minutes`).all<{ order_id: string; supplier_id: string; wait_alert: number; point_id: string; name: string; phone: string | null }>();
  let reminded = 0, escalated = 0;
  for (const r of results) {
    await env.DB.prepare(`UPDATE order_suborders SET wait_alert = wait_alert + 1, wait_alert_at = datetime('now') WHERE order_id = ? AND supplier_id = ?`).bind(r.order_id, r.supplier_id).run();
    if (r.wait_alert) {
      escalated++;
      await alertOps(env, r.point_id, `⏳ #${r.order_id}: <b>${esc(r.name)}</b> bir soatdan beri javob bermadi / не отвечает уже час${r.phone ? `\n📞 ${esc(r.phone)}` : ""}`);
      continue;
    }
    reminded++;
    const { results: lines } = await env.DB.prepare(`SELECT variant, qty, price, name FROM order_items WHERE order_id = ? AND supplier_id = ? AND from_door = 0`).bind(r.order_id, r.supplier_id).all<{ variant: string; qty: number; price: number; name: string }>();
    for (const chat of await bakeryChats(env, r.supplier_id)) await sendMessage(env, chat.id,
      `${chat.lang === "ru" ? `⏳ Заказ #${r.order_id} ждёт ответа уже ${REMIND_AFTER_MIN} минут` : `⏳ Buyurtma #${r.order_id} ${REMIND_AFTER_MIN} daqiqadan beri javob kutyapti`}\n\n${lineText(lines, chat.lang)}`, orderButtons(r.order_id, r.supplier_id, chat.lang));
  }
  return { reminded, escalated };
}

/** For the operators' fridge page: doors that paid orders still need there. */
export const doorsNeeded = async (env: Env, pointId: string) => (await env.DB.prepare(`SELECT ${DOORS_NEEDED} AS n FROM (${WAITING} AND point_id = ?)`).bind(pointId).first<{ n: number }>())?.n ?? 0;
