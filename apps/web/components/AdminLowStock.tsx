"use client";

// Admin → Running low: fridge rows at or below their supplier's warning level, emptiest first.
import { useEffect, useState } from "react";
import type { L10n } from "@/lib/data";
import { fmtStamp } from "@/lib/dates";
import { fmtWeight, type Variant } from "@/lib/sale";
import { useStore } from "@/lib/store";
import { api } from "@/lib/api";
import type { Key } from "@/lib/i18n";

type Row = { point_id: string; product_id: string; variant: Variant; qty: number; lim: number; updated_at: string; supplier: string; pname: L10n | null; ptname: L10n | null };

export function AdminLowStock() {
  const { t, l, lang } = useStore();
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => { api<Row[]>("/admin/low-stock").then(setRows).catch(() => setRows([])); }, []);
  const amount = (r: Row, q: number) => (r.variant === "kg" ? fmtWeight(q, lang) || "0" : String(q));
  return (
    <section id="low-stock" style={{ marginTop: 32 }}>
      <div className="section-head"><h2>{t("ls_admin_title")}</h2></div>
      {rows === null ? <p className="muted">{t("loading")}</p> : rows.length === 0 ? <p className="muted">{t("ls_admin_none")}</p> : (
        <table className="rf-table">
          <thead><tr><th>{t("pickup_point")}</th><th>{t("rf_item")}</th><th>{t("ls_left")}</th><th>{t("ls_level")}</th><th></th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.point_id}|${r.product_id}|${r.variant}`} className={r.qty <= 0 ? "ls-out" : ""}>
                <td>{r.ptname ? l(r.ptname) : r.point_id}</td>
                <td><b>{r.pname ? l(r.pname) : r.product_id}</b><span className="meta" style={{ display: "block" }}>{t(`v_${r.variant}` as Key)} · {r.supplier}</span></td>
                <td>{r.qty <= 0 || (r.variant === "kg" && r.qty < 100) ? <span className="stock-note out">{t("sold_out")}</span> : <span className="stock-note pre">{amount(r, r.qty)}</span>}</td>
                <td className="muted">≤ {amount(r, r.lim)}</td>
                <td className="muted">{fmtStamp(r.updated_at, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
