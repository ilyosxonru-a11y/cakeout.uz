"use client";

// Admin → Refunds: orders waiting for a decision (a supplier rejected part of them), search any order,
// refund whole orders or single lines, optionally put unpicked items back in the fridge.
import { useEffect, useState } from "react";
import { formatPrice, pointById, type L10n } from "@/lib/data";
import { fmtStamp } from "@/lib/dates";
import { fmtWeight, type Variant } from "@/lib/sale";
import { useStore } from "@/lib/store";
import { api, ApiError } from "@/lib/api";
import { Icon } from "./Icon";
import type { Key } from "@/lib/i18n";

type Line = { product_id: string; variant: Variant; supplier: string; qty: number; refunded_qty: number; price: number; unit_weight_g: number | null; name: L10n | null; supplier_status: string; reserved: number };
type Refund = { id: number; amount: number; reason: string; method: "demo" | "manual"; restocked: number; created_at: string; lines: { productId: string; variant: Variant; qty: number }[] };
export type AdminOrder = {
  id: string; status: string; total: number; refunded_amount: number; point_id: string; pay_method: string; demo_paid: number; created_at: string;
  first_name: string; username: string | null; refundable: boolean; items: Line[]; refunds: Refund[];
};
type Recent = { id: number; order_id: string; amount: number; reason: string; method: string; restocked: number; created_at: string; admin: string | null };

const amountText = (v: Variant, qty: number, w: number | null, lang: Parameters<typeof fmtWeight>[1]) => (v === "kg" ? fmtWeight(qty * 100, lang) : `${fmtWeight(w, lang)} × ${qty}`);

export function AdminRefunds() {
  const { t, lang } = useStore();
  const [data, setData] = useState<{ queue: AdminOrder[]; recent: Recent[] } | null>(null);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<AdminOrder | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = () => api<{ queue: AdminOrder[]; recent: Recent[] }>("/admin/refunds").then(setData).catch(() => setData({ queue: [], recent: [] }));
  useEffect(() => { load(); }, []);
  const search = async (id: string) => {
    setErr(null); setFound(null);
    try { setFound(await api<AdminOrder>(`/admin/orders/${encodeURIComponent(id.trim().replace(/^#/, ""))}`)); }
    catch { setErr(t("rf_not_found")); }
  };
  const done = async (id: string) => { await load(); if (found?.id === id) await search(id); };

  return (
    <section id="refunds" style={{ marginTop: 32 }}>
      <div className="section-head"><h2>{t("rf_title")}</h2></div>
      <p className="muted">{t("rf_sub")}</p>
      <form className="rf-search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) search(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value.toUpperCase())} placeholder={t("rf_search")} aria-label={t("rf_search")} />
        <button className="btn small" disabled={!q.trim()}>{t("rf_find")}</button>
      </form>
      {err && <div className="notice">{err}</div>}
      {found && <RefundCard o={found} onDone={() => done(found.id)} />}

      <h3 className="rf-h">{t("rf_queue")}</h3>
      {data === null ? <p className="muted">{t("loading")}</p> : data.queue.length === 0 ? <p className="muted">{t("rf_queue_empty")}</p>
        : data.queue.filter((o) => o.id !== found?.id).map((o) => <RefundCard key={o.id} o={o} onDone={() => done(o.id)} />)}

      {!!data?.recent.length && (
        <>
          <h3 className="rf-h">{t("rf_recent")}</h3>
          <table className="rf-table">
            <thead><tr><th>#</th><th>{t("rf_amount")}</th><th>{t("rf_reason")}</th><th>{t("rf_money")}</th><th></th></tr></thead>
            <tbody>
              {data.recent.map((r) => (
                <tr key={r.id}>
                  <td><button className="link-btn" onClick={() => { setQ(r.order_id); search(r.order_id); }}>{r.order_id}</button></td>
                  <td>{formatPrice(r.amount, lang)}</td>
                  <td>{r.reason}</td>
                  <td>{r.method === "demo" ? t("rf_m_demo") : t("rf_m_manual")}{r.restocked ? ` · ${t("rf_restocked")}` : ""}</td>
                  <td className="muted">{fmtStamp(r.created_at, lang)}{r.admin ? ` · ${r.admin}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}

function RefundCard({ o, onDone }: { o: AdminOrder; onDone: () => void }) {
  const { t, l, lang, showToast } = useStore();
  const left = (i: Line) => i.qty - i.refunded_qty;
  // Lines a supplier rejected start selected in full; everything else starts at 0.
  const [qty, setQty] = useState<Record<string, number>>(() => Object.fromEntries(o.items.map((i) => [`${i.product_id}|${i.variant}`, i.supplier_status === "rejected" ? left(i) : 0])));
  const [reason, setReason] = useState("");
  const [restock, setRestock] = useState(o.status !== "picked_up");
  const [confirm, setConfirm] = useState<"lines" | "all" | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const point = pointById(o.point_id);
  const selected = o.items.reduce((a, i) => a + (qty[`${i.product_id}|${i.variant}`] ?? 0) * i.price, 0);
  const remaining = o.total - o.refunded_amount;
  const pay = o.pay_method[0].toUpperCase() + o.pay_method.slice(1);

  const submit = async (all: boolean) => {
    setBusy(true); setErr(null);
    try {
      const lines = o.items.map((i) => ({ productId: i.product_id, variant: i.variant, qty: qty[`${i.product_id}|${i.variant}`] ?? 0 })).filter((x) => x.qty > 0);
      const r = await api<{ amount: number }>(`/admin/orders/${o.id}/refund`, { body: all ? { all: true, reason, restock } : { lines, reason, restock } });
      showToast(t("rf_done", { a: formatPrice(r.amount, lang) }));
      setConfirm(null);
      onDone();
    } catch (e) {
      setErr(t(`err_${e instanceof ApiError ? e.code.split(":")[0] : "x"}` as Key) || String(e));
    } finally { setBusy(false); }
  };

  return (
    <article className="order rf-card">
      <div className="order-head">
        <b>#{o.id}</b>
        <span className={`status st-${o.status}`}>{t(`st_${o.status}` as Key)}</span>
      </div>
      <div className="meta"><Icon name="pin" size={14} />{point ? l(point.name) : o.point_id} · {o.first_name}{o.username ? ` (@${o.username})` : ""} · {pay} · {fmtStamp(o.created_at, lang)}</div>
      <table className="rf-lines">
        <thead><tr><th>{t("rf_item")}</th><th>{t("rf_bought")}</th><th>{t("rf_refunded")}</th><th>{t("rf_refund_now")}</th></tr></thead>
        <tbody>
          {o.items.map((i) => {
            const k = `${i.product_id}|${i.variant}`;
            const n = qty[k] ?? 0;
            return (
              <tr key={k} className={i.supplier_status === "rejected" ? "rejected" : ""}>
                <td>
                  <b>{i.name ? l(i.name) : i.product_id}</b>
                  <span className="meta">{t(`v_${i.variant}` as Key)} · {i.supplier}{i.supplier_status === "rejected" ? ` · ${t("rf_rejected")}` : ""}</span>
                </td>
                <td>{amountText(i.variant, i.qty, i.unit_weight_g, lang)}<span className="meta">{formatPrice(i.price * i.qty, lang)}</span></td>
                <td>{i.refunded_qty ? amountText(i.variant, i.refunded_qty, i.unit_weight_g, lang) : "—"}</td>
                <td>
                  {o.refundable && left(i) > 0 ? (
                    <div className="qty">
                      <button onClick={() => setQty((x) => ({ ...x, [k]: Math.max(0, n - 1) }))} disabled={n <= 0} aria-label="−1"><Icon name="minus" size={14} /></button>
                      <span>{i.variant === "kg" && n > 0 ? fmtWeight(n * 100, lang) : n}</span>
                      <button onClick={() => setQty((x) => ({ ...x, [k]: Math.min(left(i), n + 1) }))} disabled={n >= left(i)} aria-label="+1"><Icon name="plus" size={14} /></button>
                    </div>
                  ) : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="rf-sum">
        <span>{t("total")}: <b>{formatPrice(o.total, lang)}</b></span>
        {o.refunded_amount > 0 && <span>{t("rf_refunded")}: <b>{formatPrice(o.refunded_amount, lang)}</b></span>}
      </div>
      {o.refunds.length > 0 && (
        <ul className="rf-history">
          {o.refunds.map((r) => <li key={r.id}>↩️ {formatPrice(r.amount, lang)} — {r.reason} <span className="meta">· {fmtStamp(r.created_at, lang)}</span></li>)}
        </ul>
      )}
      {o.refundable && remaining > 0 && (
        <div className="rf-form">
          <label>{t("rf_reason")}<input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("rf_reason_ph")} /></label>
          <label className={`check ${o.status === "picked_up" ? "dim" : ""}`}>
            <input type="checkbox" checked={restock && o.status !== "picked_up"} disabled={o.status === "picked_up"} onChange={(e) => setRestock(e.target.checked)} /> {t("rf_restock")}
          </label>
          <div className="rf-money"><Icon name="shield" size={15} />{o.demo_paid ? t("rf_m_demo_hint") : t("rf_m_manual_hint", { p: pay })}</div>
          {confirm ? (
            <div className="rf-confirm">
              <b>{t("rf_confirm", { a: formatPrice(confirm === "all" ? remaining : selected, lang) })}</b>
              <button className="btn small" disabled={busy} onClick={() => submit(confirm === "all")}>{t("rf_yes")}</button>
              <button className="btn ghost small" disabled={busy} onClick={() => setConfirm(null)}>{t("cancel")}</button>
            </div>
          ) : (
            <div className="rf-actions">
              <button className="btn small" disabled={!selected || reason.trim().length < 3} onClick={() => setConfirm("lines")}>{t("rf_selected", { a: formatPrice(selected, lang) })}</button>
              <button className="btn ghost small" disabled={reason.trim().length < 3} onClick={() => setConfirm("all")}>{t("rf_all", { a: formatPrice(remaining, lang) })}</button>
            </div>
          )}
          {err && <div className="notice">{err}</div>}
        </div>
      )}
    </article>
  );
}
