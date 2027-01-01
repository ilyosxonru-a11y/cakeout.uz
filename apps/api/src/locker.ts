// Smart locker logic (simulated hardware). Lifecycle of an order in a fridge:
//   loading  — staff got a free compartment, door opened for them
//   loaded   — door closed by staff → order is ready, customer notified with the compartment
//   opened   — customer's QR/PIN accepted, open command sent for THAT compartment
//   collected— door-closed event after the customer opened it → order picked up, compartment free
// A scan alone never marks an order collected. Doors left open / unconfirmed, temperature out of range and
// readers that stop sending heartbeats raise alerts to admins and that fridge's operators.
import type { Env } from "./env";
import { json } from "./env";
import { audit } from "./audit";
import { credentialFor } from "./security";
import { esc, sendMessage } from "./telegram";

type L = { uz?: string; ru?: string };
export type EventType = "door_opened" | "door_closed" | "temperature" | "heartbeat" | "lock_fault";
export const EVENT_TYPES: EventType[] = ["door_opened", "door_closed", "temperature", "heartbeat", "lock_fault"];
export const OFFLINE_MINUTES = 10;
export const CLOSE_CONFIRM_MINUTES = 5;
export const COMMAND_TTL_SECONDS = 60;

/** Make sure a fridge has one compartment per cell (new fridges, raised capacity). Never deletes any. */
export async function ensureCompartments(env: Env, pointId: string) {
  const p = await env.DB.prepare(`SELECT cells FROM points WHERE id = ?`).bind(pointId).first<{ cells: number }>();
  if (!p) return;
  await env.DB.prepare(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
     INSERT OR IGNORE INTO compartments (id, point_id, label, size)
     SELECT ? || '-' || printf('%02d', i), ?, printf('A%02d', i), CASE WHEN i % 4 = 0 THEN 'L' ELSE 'M' END FROM n`,
  ).bind(Math.max(1, p.cells), pointId, pointId).run();
}

async function issueOpen(env: Env, pointId: string, compartmentId: string, reason: "pickup" | "loading" | "emergency", orderId: string | null, by: string) {
  const r = await env.DB.prepare(
    `INSERT INTO locker_commands (point_id, compartment_id, command, reason, order_id, issued_by) VALUES (?, ?, 'open', ?, ?, ?) RETURNING id`,
  ).bind(pointId, compartmentId, reason, orderId, by).first<{ id: number }>();
  return r!.id;
}

/** Take a free compartment for an order (atomic). Larger orders prefer L compartments. */
async function takeCompartment(env: Env, pointId: string) {
  return env.DB.prepare(
    `UPDATE compartments SET state = 'reserved', updated_at = datetime('now')
     WHERE id = (SELECT id FROM compartments WHERE point_id = ? AND state = 'free' ORDER BY label LIMIT 1) AND state = 'free'
     RETURNING id, label`,
  ).bind(pointId).first<{ id: string; label: string }>();
}

/** Staff start loading an order: a free compartment is reserved and opened. */
export async function startLoading(env: Env, orderId: string, by: string): Promise<{ error: string } | { compartmentId: string; label: string; commandId: number }> {
  const o = await env.DB.prepare(`SELECT id, point_id, status FROM orders WHERE id = ?`).bind(orderId).first<{ id: string; point_id: string; status: string }>();
  if (!o) return { error: "not_found" };
  if (!["paid", "preparing", "ready"].includes(o.status)) return { error: "not_loadable" };
  const cur = await env.DB.prepare(`SELECT compartment_id, status FROM locker_assignments WHERE order_id = ?`).bind(orderId).first<{ compartment_id: string; status: string }>();
  if (cur && cur.status !== "cancelled") {
    if (cur.status !== "loading") return { error: "already_loaded" };
    const c = await env.DB.prepare(`SELECT id, label FROM compartments WHERE id = ?`).bind(cur.compartment_id).first<{ id: string; label: string }>();
    return { compartmentId: c!.id, label: c!.label, commandId: await issueOpen(env, o.point_id, c!.id, "loading", orderId, by) };
  }
  const comp = await takeCompartment(env, o.point_id);
  if (!comp) return { error: "no_free_compartment" };
  await env.DB.prepare(
    `INSERT INTO locker_assignments (order_id, point_id, compartment_id, status) VALUES (?, ?, ?, 'loading')
     ON CONFLICT(order_id) DO UPDATE SET compartment_id = excluded.compartment_id, status = 'loading', assigned_at = datetime('now'), loaded_at = NULL, opened_at = NULL, collected_at = NULL, close_alerted = 0`,
  ).bind(orderId, o.point_id, comp.id).run();
  return { compartmentId: comp.id, label: comp.label, commandId: await issueOpen(env, o.point_id, comp.id, "loading", orderId, by) };
}

/** The loading door closed: the order is in the fridge, ready to collect. */
async function finishLoading(env: Env, orderId: string, compartmentId: string, by: string) {
  const r = await env.DB.prepare(`UPDATE locker_assignments SET status = 'loaded', loaded_at = datetime('now'), loaded_by = ? WHERE order_id = ? AND status = 'loading'`)
    .bind(by, orderId).run();
  if (!r.meta.changes) return;
  const comp = await env.DB.prepare(`UPDATE compartments SET state = 'loaded', updated_at = datetime('now') WHERE id = ? RETURNING label`).bind(compartmentId).first<{ label: string }>();
  await env.DB.prepare(`UPDATE orders SET cell = ?, status = CASE WHEN status IN ('paid', 'preparing') THEN 'ready' ELSE status END, updated_at = datetime('now') WHERE id = ?`)
    .bind(comp?.label ?? null, orderId).run();
  const o = await env.DB.prepare(`SELECT o.user_tg_id, o.point_id, p.name AS point_name, u.lang FROM orders o JOIN points p ON p.id = o.point_id JOIN users u ON u.tg_id = o.user_tg_id WHERE o.id = ?`)
    .bind(orderId).first<{ user_tg_id: number; point_id: string; point_name: string; lang: string | null }>();
  if (!o) return;
  const lg = o.lang === "ru" ? "ru" : "uz";
  const pin = (await credentialFor(env, orderId, o.point_id)).pin ?? "—";
  const point = esc(json<L>(o.point_name, {})[lg] ?? o.point_id);
  await sendMessage(env, o.user_tg_id, lg === "ru"
    ? `📦 Заказ #${orderId} в холодильнике: ${point}, ячейка <b>${comp?.label}</b>.\nПокажите QR-код считывателю или введите код <b>${pin}</b>.`
    : `📦 Buyurtma #${orderId} muzlatgichda: ${point}, yacheyka <b>${comp?.label}</b>.\nQR kodni o'quvchiga ko'rsating yoki <b>${pin}</b> kodini kiriting.`,
    [[{ text: lg === "ru" ? "🔳 Открыть QR-код" : "🔳 QR kodni ochish", web_app: { url: `${env.SITE_ORIGIN}/app/?s=orders` } }]]);
}

/**
 * Customer's code was accepted: open the order's compartment. In demo mode an order that staff never loaded is
 * placed into a compartment automatically (simulating staff), so the full flow can be tried without operators.
 */
export async function openForPickup(env: Env, orderId: string, pointId: string, by: string): Promise<{ error: string } | { compartmentId: string; label: string; commandId: number }> {
  let a = await env.DB.prepare(`SELECT compartment_id, status FROM locker_assignments WHERE order_id = ?`).bind(orderId).first<{ compartment_id: string; status: string }>();
  if ((!a || a.status === "cancelled" || a.status === "loading") && env.DEMO_PAYMENTS === "1") {
    const s = a?.status === "loading" ? { compartmentId: a.compartment_id } : await startLoading(env, orderId, "system:demo-autoload");
    if ("error" in s) return s;
    await finishLoading(env, orderId, s.compartmentId, "system:demo-autoload");
    a = { compartment_id: s.compartmentId, status: "loaded" };
  }
  if (!a || a.status === "cancelled" || a.status === "loading") return { error: "not_loaded" };
  if (a.status === "collected") return { error: "already_collected" };
  await env.DB.prepare(`UPDATE locker_assignments SET status = 'opened', opened_at = COALESCE(opened_at, datetime('now')) WHERE order_id = ?`).bind(orderId).run();
  const c = await env.DB.prepare(`SELECT label FROM compartments WHERE id = ?`).bind(a.compartment_id).first<{ label: string }>();
  return { compartmentId: a.compartment_id, label: c?.label ?? "", commandId: await issueOpen(env, pointId, a.compartment_id, "pickup", orderId, by) };
}

/** Door closed after the customer opened it: the order is collected and the compartment is free again. */
async function finishPickup(env: Env, orderId: string, compartmentId: string, how: string) {
  const r = await env.DB.prepare(`UPDATE locker_assignments SET status = 'collected', collected_at = datetime('now'), note = ? WHERE order_id = ? AND status = 'opened'`)
    .bind(how, orderId).run();
  if (!r.meta.changes) return false;
  await env.DB.batch([
    env.DB.prepare(`UPDATE compartments SET state = 'free', door = 'closed', updated_at = datetime('now') WHERE id = ?`).bind(compartmentId),
    env.DB.prepare(`UPDATE orders SET status = 'picked_up', picked_up_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND status != 'picked_up'`).bind(orderId),
    env.DB.prepare(`UPDATE order_items SET supplier_status = 'handed_over' WHERE order_id = ? AND supplier_status != 'rejected'`).bind(orderId),
  ]);
  const o = await env.DB.prepare(`SELECT user_tg_id FROM orders WHERE id = ?`).bind(orderId).first<{ user_tg_id: number }>();
  if (o) await sendMessage(env, o.user_tg_id, `✅ Buyurtma #${orderId} olindi. Yoqimli ishtaha! 🍰\nЗаказ #${orderId} получен. Приятного аппетита!`);
  return true;
}

/** Device (or simulator) events. Returns what changed, for the caller and the tests. */
export async function handleEvent(env: Env, pointId: string, ev: { type: EventType; compartmentId?: string | null; value?: number | null }, source: string) {
  await env.DB.prepare(`INSERT INTO locker_events (point_id, compartment_id, source, type, value) VALUES (?, ?, ?, ?, ?)`)
    .bind(pointId, ev.compartmentId ?? null, source, ev.type, ev.value ?? null).run();
  // Any event proves the reader is online.
  await env.DB.prepare(`UPDATE points SET last_heartbeat_at = datetime('now'), offline_alerted = 0 WHERE id = ?`).bind(pointId).run();
  const out: Record<string, unknown> = {};
  if (ev.type === "temperature" && typeof ev.value === "number") {
    const p = await env.DB.prepare(`SELECT temp_min, temp_max, temp_alerted, name FROM points WHERE id = ?`).bind(pointId).first<{ temp_min: number; temp_max: number; temp_alerted: number; name: string }>();
    const bad = !!p && (ev.value < p.temp_min || ev.value > p.temp_max);
    await env.DB.prepare(`UPDATE points SET last_temp = ?, last_temp_at = datetime('now'), temp_alerted = ? WHERE id = ?`).bind(ev.value, bad ? 1 : 0, pointId).run();
    if (bad && p && !p.temp_alerted) {
      await alertOps(env, pointId, `🌡 ${esc(json<L>(p.name, {}).uz ?? pointId)}: ${ev.value}°C (ruxsat / норма ${p.temp_min}…${p.temp_max}°C). Muzlatgichni tekshiring! / Проверьте холодильник!`);
      out.alert = "temperature";
    }
    if (!bad && p?.temp_alerted) out.recovered = "temperature";
  }
  if ((ev.type === "door_opened" || ev.type === "door_closed") && ev.compartmentId) {
    await env.DB.prepare(`UPDATE compartments SET door = ?, updated_at = datetime('now') WHERE id = ? AND point_id = ?`)
      .bind(ev.type === "door_opened" ? "open" : "closed", ev.compartmentId, pointId).run();
    if (ev.type === "door_closed") {
      const a = await env.DB.prepare(`SELECT order_id, status FROM locker_assignments WHERE compartment_id = ? AND status IN ('loading', 'opened') ORDER BY assigned_at DESC LIMIT 1`)
        .bind(ev.compartmentId).first<{ order_id: string; status: string }>();
      if (a?.status === "loading") { await finishLoading(env, a.order_id, ev.compartmentId, source); out.loaded = a.order_id; }
      if (a?.status === "opened") { if (await finishPickup(env, a.order_id, ev.compartmentId, `door_closed:${source}`)) out.collected = a.order_id; }
    }
  }
  if (ev.type === "lock_fault") { await alertOps(env, pointId, `⚠️ ${pointId} ${ev.compartmentId ?? ""}: qulf xatosi / ошибка замка`); out.alert = "lock_fault"; }
  return out;
}

/** Device asks for its pending commands (older than the TTL expire), then acknowledges each. */
export async function pendingCommands(env: Env, pointId: string) {
  await env.DB.prepare(`UPDATE locker_commands SET status = 'expired' WHERE point_id = ? AND status = 'pending' AND created_at < datetime('now', ?)`)
    .bind(pointId, `-${COMMAND_TTL_SECONDS} seconds`).run();
  const { results } = await env.DB.prepare(`SELECT id, compartment_id, command, reason, created_at FROM locker_commands WHERE point_id = ? AND status = 'pending' ORDER BY id`).bind(pointId).all();
  return results;
}
export async function ackCommand(env: Env, pointId: string, id: number, ok: boolean) {
  const r = await env.DB.prepare(`UPDATE locker_commands SET status = ?, acked_at = datetime('now') WHERE id = ? AND point_id = ? AND status = 'pending' RETURNING compartment_id, reason, order_id`)
    .bind(ok ? "acked" : "failed", id, pointId).first<{ compartment_id: string; reason: string; order_id: string | null }>();
  if (r && !ok) await alertOps(env, pointId, `⚠️ ${pointId}: eshik ochilmadi / дверь не открылась (${r.compartment_id}${r.order_id ? `, #${r.order_id}` : ""})`);
  return !!r;
}

/** Fully refunded order still in a compartment: stop the pickup and ask staff to empty it. */
export async function cancelAssignment(env: Env, orderId: string) {
  const a = await env.DB.prepare(`UPDATE locker_assignments SET status = 'cancelled', note = 'refunded' WHERE order_id = ? AND status IN ('loading', 'loaded', 'opened') RETURNING point_id, compartment_id`)
    .bind(orderId).first<{ point_id: string; compartment_id: string }>();
  if (a) await alertOps(env, a.point_id, `↩️ #${orderId} qaytarildi — ${a.compartment_id} yacheykasini bo'shating / заказ возвращён — освободите ячейку ${a.compartment_id}`);
  return !!a;
}

/** Admin emergency open (reason required, audited). */
export async function emergencyOpen(env: Env, compartmentId: string, tgId: number, reason: string) {
  const c = await env.DB.prepare(`SELECT point_id FROM compartments WHERE id = ?`).bind(compartmentId).first<{ point_id: string }>();
  if (!c) return null;
  const id = await issueOpen(env, c.point_id, compartmentId, "emergency", null, `user:${tgId}`);
  await audit(env, { actorType: "user", actorId: tgId, action: "locker.emergency_open", entity: "compartment", entityId: compartmentId, details: { reason } });
  return id;
}

/** Operator confirms a collection when the door sensor didn't (e.g. sensor fault), with a reason. Audited. */
export async function confirmCollected(env: Env, orderId: string, tgId: number, reason: string) {
  const a = await env.DB.prepare(`SELECT compartment_id FROM locker_assignments WHERE order_id = ? AND status = 'opened'`).bind(orderId).first<{ compartment_id: string }>();
  if (!a) return false;
  const ok = await finishPickup(env, orderId, a.compartment_id, `override:user:${tgId}`);
  if (ok) await audit(env, { actorType: "user", actorId: tgId, action: "locker.override_collected", entity: "order", entityId: orderId, details: { reason } });
  return ok;
}

/** Admins plus that fridge's operators (or operators for all fridges). */
export async function alertOps(env: Env, pointId: string, text: string) {
  const ids = new Set<number>((env.ADMIN_TG_IDS ?? "").split(",").map((s) => Number(s.trim())).filter(Boolean));
  const { results } = await env.DB.prepare(
    `SELECT tg_id FROM users WHERE role = 'admin' UNION SELECT tg_id FROM user_roles WHERE role = 'locker_operator' AND (point_id IS NULL OR point_id = ?)`,
  ).bind(pointId).all<{ tg_id: number }>();
  for (const r of results) ids.add(r.tg_id);
  for (const id of ids) if (id) await sendMessage(env, id, text);
}

/** Cron: readers that went quiet, and doors opened for pickup but never closed. One alert per incident. */
export async function lockerWatch(env: Env) {
  const { results: offline } = await env.DB.prepare(
    `SELECT id FROM points WHERE active = 1 AND offline_alerted = 0 AND last_heartbeat_at IS NOT NULL AND last_heartbeat_at < datetime('now', ?)
       AND EXISTS (SELECT 1 FROM locker_devices d WHERE d.point_id = points.id AND d.active = 1)`,
  ).bind(`-${OFFLINE_MINUTES} minutes`).all<{ id: string }>();
  for (const p of offline) {
    await env.DB.prepare(`UPDATE points SET offline_alerted = 1 WHERE id = ?`).bind(p.id).run();
    await alertOps(env, p.id, `📴 ${p.id}: muzlatgich ${OFFLINE_MINUTES} daqiqadan beri aloqada emas / холодильник не на связи ${OFFLINE_MINUTES} мин`);
  }
  const { results: open } = await env.DB.prepare(
    `SELECT order_id, point_id, compartment_id FROM locker_assignments WHERE status = 'opened' AND close_alerted = 0 AND opened_at < datetime('now', ?)`,
  ).bind(`-${CLOSE_CONFIRM_MINUTES} minutes`).all<{ order_id: string; point_id: string; compartment_id: string }>();
  for (const a of open) {
    await env.DB.prepare(`UPDATE locker_assignments SET close_alerted = 1 WHERE order_id = ?`).bind(a.order_id).run();
    await alertOps(env, a.point_id, `🚪 ${a.compartment_id} (#${a.order_id}): eshik yopilmadi yoki tasdiqlanmadi / дверь не закрыта или не подтверждена`);
  }
  // Codes expired while the order is still in the fridge.
  const { results: stale } = await env.DB.prepare(
    `SELECT a.order_id, a.point_id, a.compartment_id FROM locker_assignments a JOIN pickup_credentials pc ON pc.order_id = a.order_id
     WHERE a.status = 'loaded' AND a.uncollected_alerted = 0 AND pc.used_at IS NULL AND pc.expires_at <= datetime('now')`,
  ).all<{ order_id: string; point_id: string; compartment_id: string }>();
  for (const a of stale) {
    await env.DB.prepare(`UPDATE locker_assignments SET uncollected_alerted = 1 WHERE order_id = ?`).bind(a.order_id).run();
    await alertOps(env, a.point_id, `⌛ ${a.compartment_id} (#${a.order_id}): olinmadi, kod muddati tugadi — mijozga qo'ng'iroq qiling, kodni yangilang yoki qaytaring / не забрали, код истёк — позвоните, перевыпустите код или оформите возврат`);
  }
  return { offline: offline.length, openDoors: open.length, reminders: await remindPickups(env), uncollected: stale.length };
}

export const REMIND_HOURS = 12;
/** Orders waiting in a fridge whose code expires within 12 hours get one reminder with the PIN. */
async function remindPickups(env: Env) {
  const { results } = await env.DB.prepare(
    `SELECT pc.order_id, pc.point_id, pc.expires_at, o.user_tg_id, o.cell, u.lang, p.name AS point_name
     FROM pickup_credentials pc JOIN orders o ON o.id = pc.order_id JOIN users u ON u.tg_id = o.user_tg_id JOIN points p ON p.id = pc.point_id
     JOIN locker_assignments a ON a.order_id = pc.order_id AND a.status = 'loaded'
     WHERE pc.used_at IS NULL AND pc.reminded = 0 AND pc.expires_at > datetime('now') AND pc.expires_at <= datetime('now', ?)`,
  ).bind(`+${REMIND_HOURS} hours`).all<{ order_id: string; point_id: string; expires_at: string; user_tg_id: number; cell: string | null; lang: string | null; point_name: string }>();
  for (const r of results) {
    await env.DB.prepare(`UPDATE pickup_credentials SET reminded = 1 WHERE order_id = ?`).bind(r.order_id).run();
    const lg = r.lang === "ru" ? "ru" : "uz";
    const pin = (await credentialFor(env, r.order_id, r.point_id)).pin ?? "—";
    const point = esc(json<L>(r.point_name, {})[lg] ?? r.point_id);
    const until = new Date(Date.parse(`${r.expires_at.replace(" ", "T")}Z`) + 5 * 3600_000).toISOString().slice(0, 16).replace("T", " "); // Tashkent time
    await sendMessage(env, r.user_tg_id, lg === "ru"
      ? `⏰ Заказ #${r.order_id} ждёт вас: ${point}${r.cell ? `, ячейка ${r.cell}` : ""}. Код <b>${pin}</b> действует до ${until}.`
      : `⏰ Buyurtma #${r.order_id} sizni kutmoqda: ${point}${r.cell ? `, yacheyka ${r.cell}` : ""}. <b>${pin}</b> kodi ${until} gacha amal qiladi.`,
      [[{ text: lg === "ru" ? "🔳 Открыть QR-код" : "🔳 QR kodni ochish", web_app: { url: `${env.SITE_ORIGIN}/app/?s=orders` } }]]);
  }
  return results.length;
}
