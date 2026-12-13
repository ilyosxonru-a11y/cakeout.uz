"use client";

// Admin → Finance: for a period, money taken, refunds, CakeOut commission, fridge-owner shares and each
// supplier's payable (paid / still owed). Download as CSV for the accountant.
import { useEffect, useState } from "react";
import { formatPrice } from "@/lib/data";
import { useStore } from "@/lib/store";
import { api } from "@/lib/api";

type Row = { supplier_id: string; name: string; orders: number; sales: number; commission: number; owner_fee: number; payable: number; paid_out: number; pending: number };
type Report = { from: string; to: string; payments: { count: number; gross: number; refunded: number; net: number }; commission: number; ownerShares: number; supplierPayables: number; suppliers: Row[] };

const today = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);

export function AdminFinance() {
  const { t, lang } = useStore();
  const [from, setFrom] = useState(() => `${today().slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const [r, setR] = useState<Report | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    setErr(false);
    api<Report>(`/admin/finance?from=${from}&to=${to}`).then(setR).catch(() => setErr(true));
  }, [from, to]);
  const money = (n: number) => formatPrice(n, lang);
  const csv = () => {
    if (!r) return;
    const head = ["supplier", "orders", "sales", "cakeout_commission", "fridge_owner_share", "supplier_payable", "paid_out", "still_owed"];
    const lines = r.suppliers.map((s) => [s.name, s.orders, s.sales, s.commission, s.owner_fee, s.payable, s.paid_out, s.pending]);
    const text = [head, ...lines].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([`﻿${text}`], { type: "text/csv" }));
    a.download = `cakeout-finance-${r.from}_${r.to}.csv`;
    a.click();
  };
  return (
    <section id="finance" style={{ marginTop: 32 }}>
      <div className="section-head"><h2>{t("fn_title")}</h2></div>
      <div className="rl-form">
        <label>{t("fn_from")}<input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>{t("fn_to")}<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
        <button className="btn ghost small" disabled={!r?.suppliers.length} onClick={csv}>CSV</button>
      </div>
      {err ? <div className="notice">{t("catalog_error")}</div> : !r ? <p className="muted">{t("loading")}</p> : (
        <>
          <div className="fn-cards">
            <div><span>{t("fn_taken")}</span><b>{money(r.payments.gross)}</b><em>{r.payments.count} {t("orders")}</em></div>
            <div><span>{t("fn_refunded")}</span><b>{money(r.payments.refunded)}</b></div>
            <div className="hl"><span>{t("fn_commission")}</span><b>{money(r.commission)}</b></div>
            <div><span>{t("fn_owners")}</span><b>{money(r.ownerShares)}</b></div>
            <div><span>{t("fn_payables")}</span><b>{money(r.supplierPayables)}</b></div>
          </div>
          {r.suppliers.length === 0 ? <p className="muted">{t("fn_none")}</p> : (
            <table className="rf-table">
              <thead><tr><th>{t("supplier")}</th><th>{t("orders")}</th><th>{t("fn_sales")}</th><th>{t("fn_commission")}</th><th>{t("fn_owners")}</th><th>{t("fn_payable")}</th><th>{t("fn_owed")}</th></tr></thead>
              <tbody>
                {r.suppliers.map((s) => (
                  <tr key={s.supplier_id}><td>{s.name}</td><td>{s.orders}</td><td>{money(s.sales)}</td><td>{money(s.commission)}</td><td>{money(s.owner_fee)}</td><td>{money(s.payable)}</td><td><b>{money(s.pending)}</b></td></tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="meta">{t("fn_note")}</p>
        </>
      )}
    </section>
  );
}
