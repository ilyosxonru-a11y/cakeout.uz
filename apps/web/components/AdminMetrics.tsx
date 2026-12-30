"use client";

// Admin → Pilot results: is the pilot working? Each number next to its target (docs/PILOT.md).
import { useEffect, useState } from "react";
import { formatPrice, type L10n } from "@/lib/data";
import { useStore } from "@/lib/store";
import { api } from "@/lib/api";
import type { Key } from "@/lib/i18n";

type Metrics = {
  orders: { created: number; paid: number; paidRate: number | null; sales: number; average: number | null };
  customers: { total: number; repeat: number; repeatRate: number | null };
  pickup: { collected: number; collectedRate: number | null; uncollected: number; minutesToFridge: number | null; minutesToPickup: number | null };
  problems: { refundedOrders: number; refundRate: number | null; rejectedParts: number; rejectRate: number | null; failedOpens: number; lockFaults: number; manualOpens: number; temperatureOkRate: number | null };
  topProducts: { product_id: string; name: L10n | null; orders: number; sales: number }[];
  fridges: { point_id: string; name: L10n | null; orders: number; sales: number }[];
};
const day = (ago: number) => new Date(Date.now() + 5 * 3600_000 - ago * 86400_000).toISOString().slice(0, 10);

export function AdminMetrics() {
  const { t, l, lang } = useStore();
  const [from, setFrom] = useState(() => day(27));
  const [to, setTo] = useState(() => day(0));
  const [m, setM] = useState<Metrics | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => { setErr(false); api<Metrics>(`/admin/metrics?from=${from}&to=${to}`).then(setM).catch(() => setErr(true)); }, [from, to]);
  const pct = (v: number | null) => (v === null ? "—" : `${v}%`);
  const time = (v: number | null) => (v === null ? "—" : v < 90 ? t("mt_min", { n: v }) : t("mt_hours", { n: Math.round(v / 6) / 10 }));
  // [label, value, target text, met?]  met = null → not enough data yet
  const goals: [Key, string, string, boolean | null][] = m ? [
    ["mt_paid_rate", pct(m.orders.paidRate), "≥ 70%", m.orders.paidRate === null ? null : m.orders.paidRate >= 70],
    ["mt_collected", pct(m.pickup.collectedRate), "≥ 95%", m.pickup.collectedRate === null ? null : m.pickup.collectedRate >= 95],
    ["mt_repeat", pct(m.customers.repeatRate), "≥ 25%", m.customers.repeatRate === null ? null : m.customers.repeatRate >= 25],
    ["mt_refunds", pct(m.problems.refundRate), "≤ 5%", m.problems.refundRate === null ? null : m.problems.refundRate <= 5],
    ["mt_rejects", pct(m.problems.rejectRate), "≤ 3%", m.problems.rejectRate === null ? null : m.problems.rejectRate <= 3],
    ["mt_temp", pct(m.problems.temperatureOkRate), "≥ 99%", m.problems.temperatureOkRate === null ? null : m.problems.temperatureOkRate >= 99],
  ] : [];
  return (
    <section id="metrics" style={{ marginTop: 32 }}>
      <div className="section-head"><h2>{t("mt_title")}</h2></div>
      <div className="rl-form">
        <label>{t("fn_from")}<input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>{t("fn_to")}<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      {err ? <div className="notice">{t("catalog_error")}</div> : !m ? <p className="muted">{t("loading")}</p> : (
        <>
          <div className="fn-cards">
            <div><span>{t("mt_orders")}</span><b>{m.orders.paid}</b><em>{formatPrice(m.orders.sales, lang)}</em></div>
            <div><span>{t("mt_average")}</span><b>{m.orders.average === null ? "—" : formatPrice(m.orders.average, lang)}</b></div>
            <div><span>{t("ac_title")}</span><b>{m.customers.total}</b><em>{t("mt_repeat_n", { n: m.customers.repeat })}</em></div>
            <div><span>{t("mt_to_fridge")}</span><b>{time(m.pickup.minutesToFridge)}</b></div>
            <div><span>{t("mt_to_pickup")}</span><b>{time(m.pickup.minutesToPickup)}</b></div>
            <div><span>{t("mt_door")}</span><b>{m.problems.failedOpens + m.problems.lockFaults}</b><em>{t("mt_manual", { n: m.problems.manualOpens })}</em></div>
          </div>
          <table className="rf-table">
            <thead><tr><th>{t("mt_goal")}</th><th>{t("mt_now")}</th><th>{t("mt_target")}</th><th /></tr></thead>
            <tbody>{goals.map(([label, value, target, met]) => (
              <tr key={label}><td>{t(label)}</td><td><b>{value}</b></td><td className="muted">{target}</td><td><span className={`stock-note ${met === null ? "out" : met ? "" : "pre"}`}>{met === null ? t("mt_no_data") : met ? t("mt_ok") : t("mt_watch")}</span></td></tr>
            ))}</tbody>
          </table>
          {m.topProducts.length > 0 && (
            <div className="ao-detail">
              <div><b>{t("mt_top")}</b><ul>{m.topProducts.map((p) => <li key={p.product_id}>{p.name ? l(p.name) : p.product_id} · {formatPrice(p.sales, lang)}</li>)}</ul></div>
              <div><b>{t("pl_fridges")}</b><ul>{m.fridges.map((p) => <li key={p.point_id}>{p.name ? l(p.name) : p.point_id} · {p.orders} · {formatPrice(p.sales, lang)}</li>)}</ul></div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
