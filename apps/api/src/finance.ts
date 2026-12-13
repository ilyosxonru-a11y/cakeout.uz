// Finance report for a period (Tashkent dates): money taken, refunds, CakeOut commission, fridge-owner shares
// and what each supplier is owed — straight from the ledger (refunds are negative rows, so totals are net).
import type { Env } from "./env";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export function period(from?: string, to?: string) {
  const today = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
  const f = from && DAY.test(from) ? from : `${today.slice(0, 8)}01`;
  const t = to && DAY.test(to) ? to : today;
  return f <= t ? { from: f, to: t } : null;
}

export async function financeReport(env: Env, from: string, to: string) {
  const inRange = (col: string) => `date(${col}, '+5 hours') BETWEEN ? AND ?`;
  const [pay, parties, bySupplier] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS gross, COALESCE(SUM(refunded_amount), 0) AS refunded FROM payments WHERE ${inRange("created_at")}`)
      .bind(from, to).first<{ n: number; gross: number; refunded: number }>(),
    env.DB.prepare(
      `SELECT sp.party_type, COALESCE(SUM(sp.amount), 0) AS amount FROM order_splits sp JOIN orders o ON o.id = sp.order_id
       WHERE sp.status != 'cancelled' AND ${inRange("o.paid_at")} GROUP BY sp.party_type`,
    ).bind(from, to).all<{ party_type: string; amount: number }>(),
    env.DB.prepare(
      `SELECT sp.supplier_id, s.name, COUNT(DISTINCT sp.order_id) AS orders,
         SUM(sp.amount) AS sales,
         SUM(CASE WHEN sp.party_type = 'platform' THEN sp.amount ELSE 0 END) AS commission,
         SUM(CASE WHEN sp.party_type = 'point_owner' THEN sp.amount ELSE 0 END) AS owner_fee,
         SUM(CASE WHEN sp.party_type = 'supplier' THEN sp.amount ELSE 0 END) AS payable,
         SUM(CASE WHEN sp.party_type = 'supplier' AND sp.status = 'paid_out' THEN sp.amount ELSE 0 END) AS paid_out,
         SUM(CASE WHEN sp.party_type = 'supplier' AND sp.status = 'pending' THEN sp.amount ELSE 0 END) AS pending
       FROM order_splits sp JOIN orders o ON o.id = sp.order_id JOIN suppliers s ON s.id = sp.supplier_id
       WHERE sp.status != 'cancelled' AND ${inRange("o.paid_at")} GROUP BY sp.supplier_id ORDER BY sales DESC`,
    ).bind(from, to).all<Record<string, number | string>>(),
  ]);
  const of = (t: string) => parties.results.find((r) => r.party_type === t)?.amount ?? 0;
  return {
    from, to, currency: "UZS",
    payments: { count: pay?.n ?? 0, gross: pay?.gross ?? 0, refunded: pay?.refunded ?? 0, net: (pay?.gross ?? 0) - (pay?.refunded ?? 0) },
    // Ledger totals for orders paid in the period (after refunds): where the money goes.
    commission: of("platform"), ownerShares: of("point_owner"), supplierPayables: of("supplier"),
    suppliers: bySupplier.results,
  };
}
