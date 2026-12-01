// Refrigerator owners: contracts (monthly rent or % of sales), rent accrual, and income reports.
import type { Env } from "./env";
import { json } from "./env";
import { tashkentDay } from "./bookings";
import { maskPayout } from "./money";

/** Tashkent month "YYYY-MM" for now (or an offset in months). */
export function tashkentMonth(now = Date.now(), offsetMonths = 0): string {
  const [y, m] = tashkentDay(now).split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + offsetMonths, 1));
  return d.toISOString().slice(0, 7);
}

/** All months from `from` to `to` inclusive ("YYYY-MM"). Empty if from > to. Capped at 120. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  while ((y < ty || (y === ty && m <= tm)) && out.length < 120) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m++;
    if (m > 12) { m = 1; y++; }
  }
  return out;
}

/** Last n months ending with the current one, oldest first. */
export const lastMonths = (n: number, now = Date.now()) => monthsBetween(tashkentMonth(now, -(n - 1)), tashkentMonth(now));

/**
 * Create rent rows for every rent-contract point from its contract month up to the current month.
 * Idempotent (UNIQUE point+month), so it's safe to run daily and before reads.
 */
export async function ensureRent(env: Env, now = Date.now()) {
  const { results } = await env.DB.prepare(
    `SELECT id, rent_monthly, contract_start FROM points WHERE contract_type = 'rent' AND rent_monthly > 0 AND owner_name IS NOT NULL`,
  ).all<{ id: string; rent_monthly: number; contract_start: string | null }>();
  const current = tashkentMonth(now);
  const stmts = results.flatMap((p) =>
    monthsBetween((p.contract_start ?? tashkentDay(now)).slice(0, 7), current).map((month) =>
      env.DB.prepare(`INSERT OR IGNORE INTO rent_payments (point_id, month, amount) VALUES (?, ?, ?)`).bind(p.id, month, p.rent_monthly)),
  );
  if (stmts.length) await env.DB.batch(stmts);
}

type PointRow = {
  id: string; name: string; kind: string; cells: number; contract_type: "percent" | "rent"; contract_fee_bp: number | null;
  rent_monthly: number | null; contract_start: string | null; owner_name: string | null; owner_payout_method: string | null; owner_payout_details: string | null;
};

export async function ownedPoints(env: Env, tgId: number) {
  const { results } = await env.DB.prepare(
    `SELECT id, name, kind, cells, contract_type, contract_fee_bp, rent_monthly, contract_start, owner_name, owner_payout_method, owner_payout_details
     FROM points WHERE owner_tg_id = ? ORDER BY id`,
  ).bind(tgId).all<PointRow>();
  return results;
}

/** Everything an owner sees: their points + contract, balance, monthly income for the last 12 months. */
export async function ownerSummary(env: Env, tgId: number, defaultOwnerBp: number) {
  await ensureRent(env);
  const pts = await ownedPoints(env, tgId);
  if (!pts.length) return null;
  const ids = pts.map((p) => p.id);
  const q = ids.map(() => "?").join(",");
  const months = lastMonths(12);
  const today = tashkentDay();

  const [shares, rents, sales, bookings] = await Promise.all([
    // % contract income per month (by payment month, Tashkent time)
    env.DB.prepare(
      `SELECT sp.party_id AS point_id, strftime('%Y-%m', o.paid_at, '+5 hours') AS month, sp.status, SUM(sp.amount) AS amount
       FROM order_splits sp JOIN orders o ON o.id = sp.order_id
       WHERE sp.party_type = 'point_owner' AND sp.status != 'cancelled' AND sp.party_id IN (${q}) GROUP BY 1, 2, 3`,
    ).bind(...ids).all<{ point_id: string; month: string; status: string; amount: number }>(),
    env.DB.prepare(`SELECT point_id, month, status, amount FROM rent_payments WHERE point_id IN (${q})`).bind(...ids)
      .all<{ point_id: string; month: string; status: string; amount: number }>(),
    // Sales through the owner's refrigerators per month (for context and % contracts)
    env.DB.prepare(
      `SELECT o.point_id, strftime('%Y-%m', o.paid_at, '+5 hours') AS month, COUNT(*) AS orders, SUM(o.total - o.refunded_amount) AS total
       FROM orders o WHERE o.paid_at IS NOT NULL AND o.status NOT IN ('cancelled', 'refunded') AND o.point_id IN (${q}) GROUP BY 1, 2`,
    ).bind(...ids).all<{ point_id: string; month: string; orders: number; total: number }>(),
    // How full the refrigerators are booked from today on
    env.DB.prepare(`SELECT point_id, day, SUM(cells) AS cells FROM bookings WHERE status = 'booked' AND day >= ? AND point_id IN (${q}) GROUP BY 1, 2 ORDER BY day LIMIT 200`)
      .bind(today, ...ids).all<{ point_id: string; day: string; cells: number }>(),
  ]);

  const income = [...shares.results, ...rents.results];
  const sum = (rows: { amount: number }[]) => rows.reduce((a, r) => a + r.amount, 0);
  const monthly = months.map((m) => {
    const rows = income.filter((r) => r.month === m);
    const s = sales.results.filter((r) => r.month === m);
    return {
      month: m,
      sales: s.reduce((a, r) => a + r.total, 0),
      orders: s.reduce((a, r) => a + r.orders, 0),
      percent: sum(shares.results.filter((r) => r.month === m)),
      rent: sum(rents.results.filter((r) => r.month === m)),
      income: sum(rows),
      paidOut: sum(rows.filter((r) => r.status === "paid_out")),
    };
  });

  return {
    points: pts.map((p) => ({
      id: p.id, name: json(p.name, null), kind: p.kind, cells: p.cells, ownerName: p.owner_name,
      contract: { type: p.contract_type, feeBp: p.contract_type === "percent" ? p.contract_fee_bp ?? defaultOwnerBp : null, rentMonthly: p.rent_monthly, start: p.contract_start },
      payout: maskPayout(p.owner_payout_method, p.owner_payout_details),
      bookings: bookings.results.filter((b) => b.point_id === p.id).slice(0, 14).map((b) => ({ day: b.day, cells: b.cells })),
    })),
    balance: { pending: sum(income.filter((r) => r.status === "pending")), paidOut: sum(income.filter((r) => r.status === "paid_out")) },
    thisMonth: monthly[monthly.length - 1],
    monthly,
    payoutReady: pts.every((p) => !!p.owner_payout_method),
  };
}

/** Supplier: per-month sales, fees and net income (last 12 months). */
export async function supplierMonthly(env: Env, supplierId: string) {
  const { results } = await env.DB.prepare(
    `SELECT strftime('%Y-%m', o.paid_at, '+5 hours') AS month, sp.party_type, sp.status, SUM(sp.amount) AS amount, COUNT(DISTINCT sp.order_id) AS orders
     FROM order_splits sp JOIN orders o ON o.id = sp.order_id
     WHERE sp.supplier_id = ? AND sp.status != 'cancelled' GROUP BY 1, 2, 3`,
  ).bind(supplierId).all<{ month: string; party_type: string; status: string; amount: number; orders: number }>();
  return lastMonths(12).map((m) => {
    const r = results.filter((x) => x.month === m);
    const of = (t: string) => r.filter((x) => x.party_type === t).reduce((a, x) => a + x.amount, 0);
    const net = of("supplier");
    return {
      month: m,
      orders: Math.max(0, ...r.filter((x) => x.party_type === "supplier").map((x) => x.orders), 0),
      sales: net + of("platform") + of("point_owner"),
      platformFee: of("platform"),
      ownerFee: of("point_owner"),
      net,
      paidOut: r.filter((x) => x.party_type === "supplier" && x.status === "paid_out").reduce((a, x) => a + x.amount, 0),
    };
  });
}

/** CakeOut: per-month totals for the admin report (last 12 months). */
export async function platformMonthly(env: Env) {
  await ensureRent(env);
  const [splits, rents] = await Promise.all([
    env.DB.prepare(
      `SELECT strftime('%Y-%m', o.paid_at, '+5 hours') AS month, sp.party_type, SUM(sp.amount) AS amount, COUNT(DISTINCT sp.order_id) AS orders
       FROM order_splits sp JOIN orders o ON o.id = sp.order_id WHERE sp.status != 'cancelled' GROUP BY 1, 2`,
    ).all<{ month: string; party_type: string; amount: number; orders: number }>(),
    env.DB.prepare(`SELECT month, SUM(amount) AS amount FROM rent_payments GROUP BY month`).all<{ month: string; amount: number }>(),
  ]);
  return lastMonths(12).map((m) => {
    const r = splits.results.filter((x) => x.month === m);
    const of = (t: string) => r.find((x) => x.party_type === t)?.amount ?? 0;
    const rent = rents.results.find((x) => x.month === m)?.amount ?? 0;
    const platform = of("platform");
    return {
      month: m,
      orders: r.find((x) => x.party_type === "supplier")?.orders ?? 0,
      sales: platform + of("point_owner") + of("supplier"),
      platformIncome: platform,
      ownerShares: of("point_owner"),
      rent,
      suppliers: of("supplier"),
      net: platform - rent,
    };
  });
}

/** Link the signed-in Telegram user to the point whose invite code this is (one-time). */
export async function claimOwner(env: Env, code: string, user: { id: number; first_name: string }) {
  if (!/^[A-Za-z0-9]{10,32}$/.test(code)) return null;
  const p = await env.DB.prepare(`SELECT id, name FROM points WHERE owner_invite = ?`).bind(code).first<{ id: string; name: string }>();
  if (!p) return null;
  await env.DB.prepare(`UPDATE points SET owner_tg_id = ?, owner_name = COALESCE(owner_name, ?), owner_invite = NULL WHERE id = ?`)
    .bind(user.id, user.first_name, p.id).run();
  return { id: p.id, name: json<Record<string, string>>(p.name, {}) };
}
