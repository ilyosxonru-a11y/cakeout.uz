// Pilot success metrics for a period (Tashkent dates), by the day the order was paid (or created, for conversion).
// Read-only. Rates are null when there is nothing to divide by, so an empty period never looks like 0 % or 100 %.
import type { Env } from "./env";
import { json } from "./env";

const rate = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null);
const median = (v: number[]) => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2); };

export async function pilotMetrics(env: Env, from: string, to: string) {
  const on = (col: string) => `date(${col}, '+5 hours') BETWEEN ? AND ?`;
  const [created, orders, rejected, sub, events, failedOpens, overrides, top, fridges] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS n, SUM(CASE WHEN paid_at IS NOT NULL THEN 1 ELSE 0 END) AS paid FROM orders WHERE ${on("created_at")}`).bind(from, to).first<{ n: number; paid: number | null }>(),
    env.DB.prepare(
      `SELECT o.user_tg_id AS u, o.status, o.total, o.refunded_amount AS refunded,
         (julianday(COALESCE(a.loaded_at, d.at)) - julianday(o.paid_at)) * 1440 AS to_fridge, (julianday(o.picked_up_at) - julianday(COALESCE(a.loaded_at, d.at))) * 1440 AS to_pickup,
         (SELECT COUNT(*) FROM orders x WHERE x.user_tg_id = o.user_tg_id AND x.paid_at IS NOT NULL AND x.paid_at < o.paid_at) AS earlier,
         EXISTS (SELECT 1 FROM pickup_credentials pc WHERE pc.order_id = o.id AND pc.used_at IS NULL AND pc.expires_at <= datetime('now')) AS expired
       FROM orders o LEFT JOIN locker_assignments a ON a.order_id = o.id
         LEFT JOIN (SELECT order_id, MAX(loaded_at) AS at FROM door_items WHERE baked_for_order = 1 GROUP BY order_id) d ON d.order_id = o.id -- put behind a door by the bakery
       WHERE o.paid_at IS NOT NULL AND ${on("o.paid_at")}`,
    ).bind(from, to).all<{ u: number; status: string; total: number; refunded: number; to_fridge: number | null; to_pickup: number | null; earlier: number; expired: number }>(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM order_suborders so JOIN orders o ON o.id = so.order_id WHERE so.status = 'rejected' AND ${on("o.paid_at")}`).bind(from, to).first<{ n: number }>(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM order_suborders so JOIN orders o ON o.id = so.order_id WHERE o.paid_at IS NOT NULL AND ${on("o.paid_at")}`).bind(from, to).first<{ n: number }>(),
    env.DB.prepare(
      `SELECT SUM(CASE WHEN e.type = 'temperature' THEN 1 ELSE 0 END) AS temps, SUM(CASE WHEN e.type = 'temperature' AND (e.value < p.temp_min OR e.value > p.temp_max) THEN 1 ELSE 0 END) AS temps_bad,
         SUM(CASE WHEN e.type = 'lock_fault' THEN 1 ELSE 0 END) AS faults FROM locker_events e JOIN points p ON p.id = e.point_id WHERE ${on("e.created_at")}`,
    ).bind(from, to).first<{ temps: number | null; temps_bad: number | null; faults: number | null }>(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM locker_commands WHERE status = 'failed' AND ${on("created_at")}`).bind(from, to).first<{ n: number }>(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM audit_log WHERE action IN ('locker.override_collected', 'locker.emergency_open') AND ${on("created_at")}`).bind(from, to).first<{ n: number }>(),
    env.DB.prepare(
      `SELECT i.product_id, MAX(i.name) AS name, COUNT(DISTINCT i.order_id) AS orders, SUM(i.price * (i.qty - i.refunded_qty)) AS sales FROM order_items i JOIN orders o ON o.id = i.order_id
       WHERE o.paid_at IS NOT NULL AND ${on("o.paid_at")} GROUP BY i.product_id ORDER BY sales DESC LIMIT 5`,
    ).bind(from, to).all<{ product_id: string; name: string; orders: number; sales: number }>(),
    env.DB.prepare(
      `SELECT o.point_id, p.name, COUNT(*) AS orders, SUM(o.total - o.refunded_amount) AS sales FROM orders o JOIN points p ON p.id = o.point_id
       WHERE o.paid_at IS NOT NULL AND ${on("o.paid_at")} GROUP BY o.point_id ORDER BY sales DESC`,
    ).bind(from, to).all<{ point_id: string; name: string; orders: number; sales: number }>(),
  ]);
  const paid = orders.results, n = paid.length;
  const customers = new Set(paid.map((o) => o.u)).size;
  const perCustomer = new Map<number, number>();
  for (const o of paid) perCustomer.set(o.u, (perCustomer.get(o.u) ?? 0) + 1 + (perCustomer.has(o.u) ? 0 : o.earlier));
  const collected = paid.filter((o) => o.status === "picked_up").length;
  const uncollected = paid.filter((o) => o.expired && !["picked_up", "refunded"].includes(o.status)).length;
  const mins = (k: "to_fridge" | "to_pickup") => median(paid.map((o) => o[k]).filter((v): v is number => v !== null && v >= 0));
  return {
    from, to, currency: "UZS",
    orders: { created: created?.n ?? 0, paid: n, paidRate: rate(created?.paid ?? 0, created?.n ?? 0), sales: paid.reduce((a, o) => a + o.total - o.refunded, 0), average: n ? Math.round(paid.reduce((a, o) => a + o.total, 0) / n) : null },
    customers: { total: customers, repeat: [...perCustomer.values()].filter((v) => v > 1).length, repeatRate: rate([...perCustomer.values()].filter((v) => v > 1).length, customers) },
    pickup: { collected, collectedRate: rate(collected, collected + uncollected), uncollected, minutesToFridge: mins("to_fridge"), minutesToPickup: mins("to_pickup") },
    problems: {
      refundedOrders: paid.filter((o) => o.refunded > 0).length, refundRate: rate(paid.filter((o) => o.refunded > 0).length, n),
      rejectedParts: rejected?.n ?? 0, rejectRate: rate(rejected?.n ?? 0, sub?.n ?? 0),
      failedOpens: failedOpens?.n ?? 0, lockFaults: events?.faults ?? 0, manualOpens: overrides?.n ?? 0,
      temperatureOkRate: rate((events?.temps ?? 0) - (events?.temps_bad ?? 0), events?.temps ?? 0),
    },
    topProducts: top.results.map((r) => ({ ...r, name: json(r.name, null) })),
    fridges: fridges.results.map((r) => ({ ...r, name: json(r.name, null) })),
  };
}
