"use client";

// Admin → everyday operations: all orders (filters + full detail), customers, door readers, audit log.
import { useEffect, useState } from "react";
import { formatPrice, points, type L10n } from "@/lib/data";
import { fmtStamp } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { api, ApiError } from "@/lib/api";
import type { Key } from "@/lib/i18n";

type OrderRow = { id: string; status: string; total: number; refunded_amount: number; point_id: string; pay_method: string; demo_paid: number; created_at: string; tg_id: number; first_name: string; username: string | null; locker: string | null; cell: string | null };
type Detail = { items: { product_id: string; variant: string; qty: number; refunded_qty: number; price: number; name: L10n | null; supplier: string; supplier_status: string }[]; refunds: { id: number; amount: number; reason: string }[];
  locker: { status: string; label: string; loaded_at: string | null; opened_at: string | null; collected_at: string | null; note: string | null } | null };
type Pay = { payments: { id: number; provider: string; amount: number; status: string; refunded_amount: number; created_at: string }[]; events: { id: number; type: string; provider: string; amount: number | null; created_at: string }[] };
type Audit = { id: number; actor_type: string; actor_id: string | null; action: string; entity: string | null; entity_id: string | null; status: number | null; details: unknown; created_at: string };
const STATUSES = ["awaiting_payment", "paid", "preparing", "ready", "picked_up", "cancelled", "refunded"];

export function AdminOrders() {
  const { t, l, lang } = useStore();
  const [status, setStatus] = useState(""); const [point, setPoint] = useState(""); const [q, setQ] = useState("");
  const [rows, setRows] = useState<OrderRow[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const p = new URLSearchParams({ ...(status && { status }), ...(point && { point }), ...(q.trim() && { q: q.trim() }) });
    const id = setTimeout(() => api<OrderRow[]>(`/admin/orders?${p}`).then(setRows).catch(() => setRows([])), 250);
    return () => clearTimeout(id);
  }, [status, point, q]);
  const pointName = (id: string) => { const p = points.find((x) => x.id === id); return p ? l(p.name) : id; };
  return (
    <section id="orders" style={{ marginTop: 32 }}>
      <div className="section-head"><h2>{t("ao_title")}</h2></div>
      <div className="rl-form">
        <label>{t("rl_person")} / #<input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ao_search")} /></label>
        <label>{t("ao_status")}<select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">{t("all")}</option>{STATUSES.map((s) => <option key={s} value={s}>{t(`st_${s}` as Key)}</option>)}</select></label>
        <label>{t("pickup_point")}<select value={point} onChange={(e) => setPoint(e.target.value)}><option value="">{t("all")}</option>{points.map((p) => <option key={p.id} value={p.id}>{l(p.name)}</option>)}</select></label>
      </div>
      {rows === null ? <p className="muted">{t("loading")}</p> : rows.length === 0 ? <p className="muted">{t("ao_none")}</p> : (
        <table className="rf-table">
          <thead><tr><th>#</th><th>{t("rl_person")}</th><th>{t("pickup_point")}</th><th>{t("ao_status")}</th><th>{t("total")}</th><th>{t("ao_locker")}</th><th></th></tr></thead>
          <tbody>
            {rows.map((o) => [
              <tr key={o.id} className="ao-row" onClick={() => setOpen(open === o.id ? null : o.id)}>
                <td><b>{o.id}</b></td><td>{o.first_name}{o.username ? ` @${o.username}` : ""}</td><td>{pointName(o.point_id)}</td>
                <td><span className={`status st-${o.status}`}>{t(`st_${o.status}` as Key)}</span></td>
                <td>{formatPrice(o.total, lang)}{o.refunded_amount ? <span className="meta"> −{formatPrice(o.refunded_amount, lang)}</span> : null}</td>
                <td>{o.locker ? `${t(`ao_l_${o.locker}` as Key)}${o.cell ? ` · ${o.cell}` : ""}` : "—"}</td>
                <td className="muted">{fmtStamp(o.created_at, lang)}</td>
              </tr>,
              open === o.id && <tr key={`${o.id}-d`}><td colSpan={7}><OrderDetail id={o.id} /></td></tr>,
            ])}
          </tbody>
        </table>
      )}
    </section>
  );
}

function OrderDetail({ id }: { id: string }) {
  const { t, l, lang } = useStore();
  const [d, setD] = useState<Detail | null>(null); const [p, setP] = useState<Pay | null>(null); const [a, setA] = useState<Audit[] | null>(null);
  useEffect(() => {
    api<Detail>(`/admin/orders/${id}`).then(setD).catch(() => null);
    api<Pay>(`/admin/payments?order=${id}`).then(setP).catch(() => null);
    api<Audit[]>(`/admin/audit?id=${id}`).then(setA).catch(() => null);
  }, [id]);
  if (!d) return <p className="muted">{t("loading")}</p>;
  return (
    <div className="ao-detail">
      <div>
        <b>{t("ao_items")}</b>
        <ul>{d.items.map((i) => <li key={i.product_id + i.variant}>{i.name ? l(i.name) : i.product_id} · {t(`v_${i.variant}` as Key)} × {i.qty}{i.refunded_qty ? ` (−${i.refunded_qty})` : ""} · {i.supplier} · {t(`ss_${i.supplier_status}` as Key)}</li>)}</ul>
      </div>
      <div>
        <b>{t("ao_payments")}</b>
        <ul>
          {p?.payments.map((x) => <li key={`p${x.id}`}>{x.provider} · {formatPrice(x.amount, lang)} · {x.status}{x.refunded_amount ? ` (−${formatPrice(x.refunded_amount, lang)})` : ""}</li>)}
          {p?.events.map((e) => <li key={`e${e.id}`} className="meta">{fmtStamp(e.created_at, lang)} · {e.type}{e.amount != null ? ` · ${formatPrice(e.amount, lang)}` : ""}</li>)}
          {p && !p.payments.length && !p.events.length && <li className="meta">—</li>}
        </ul>
      </div>
      <div>
        <b>{t("ao_locker")}</b>
        <p className="meta">{d.locker ? `${t(`ao_l_${d.locker.status}` as Key)} · ${d.locker.label}${d.locker.loaded_at ? ` · ${t("ao_loaded")} ${fmtStamp(d.locker.loaded_at, lang)}` : ""}${d.locker.collected_at ? ` · ${t("ao_collected")} ${fmtStamp(d.locker.collected_at, lang)}` : ""}${d.locker.note ? ` · ${d.locker.note}` : ""}` : "—"}</p>
        <b>{t("au_title")}</b>
        <ul>{(a ?? []).slice(0, 12).map((x) => <li key={x.id} className="meta">{fmtStamp(x.created_at, lang)} · {x.action} · {x.actor_type}:{x.actor_id}</li>)}</ul>
      </div>
    </div>
  );
}

export function AdminCustomers() {
  const { t, lang } = useStore();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<{ tg_id: number; first_name: string; username: string | null; phone: string | null; role: string; orders: number; spent: number; last_order: string | null }[] | null>(null);
  useEffect(() => { const id = setTimeout(() => api<typeof rows>(`/admin/customers${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`).then(setRows).catch(() => setRows([])), 250); return () => clearTimeout(id); }, [q]);
  return (
    <section id="customers" style={{ marginTop: 32 }}>
      <div className="section-head"><h2>{t("ac_title")}</h2></div>
      <div className="rl-form"><label>{t("rl_person")}<input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ac_search")} /></label></div>
      {rows === null ? <p className="muted">{t("loading")}</p> : (
        <table className="rf-table">
          <thead><tr><th>{t("rl_person")}</th><th>Telegram ID</th><th>{t("phone")}</th><th>{t("orders")}</th><th>{t("ac_spent")}</th><th>{t("ac_last")}</th></tr></thead>
          <tbody>{rows.map((u) => <tr key={u.tg_id}><td>{u.first_name}{u.username ? ` @${u.username}` : ""} {u.role !== "customer" && <span className="meta">· {u.role}</span>}</td><td>{u.tg_id}</td><td>{u.phone ?? "—"}</td><td>{u.orders}</td><td>{formatPrice(u.spent, lang)}</td><td className="muted">{u.last_order ? fmtStamp(u.last_order, lang) : "—"}</td></tr>)}</tbody>
        </table>
      )}
    </section>
  );
}

export function AdminDevices() {
  const { t, l, lang, showToast } = useStore();
  const [rows, setRows] = useState<{ id: string; point_id: string; name: string; active: number; created_at: string; last_seen_at: string | null }[] | null>(null);
  const [point, setPoint] = useState(points[0]?.id ?? ""); const [name, setName] = useState(""); const [made, setMade] = useState<{ id: string; key: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = () => api<typeof rows>("/admin/lockers/devices").then(setRows).catch(() => setRows([]));
  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => { load(); }, []);
  const add = async () => {
    setErr(null);
    try { setMade(await api<{ id: string; key: string }>("/admin/lockers/devices", { body: { pointId: point, name } })); setName(""); load(); }
    catch (e) { setErr(t(`err_${e instanceof ApiError ? e.code : "x"}` as Key)); }
  };
  const pointName = (id: string) => { const p = points.find((x) => x.id === id); return p ? l(p.name) : id; };
  return (
    <section id="devices" style={{ marginTop: 32 }}>
      <div className="section-head"><h2>{t("dv_title")}</h2></div>
      <p className="muted">{t("dv_hint")}</p>
      <div className="rl-form">
        <label>{t("pickup_point")}<select value={point} onChange={(e) => setPoint(e.target.value)}>{points.map((p) => <option key={p.id} value={p.id}>{l(p.name)}</option>)}</select></label>
        <label>{t("pl_name")}<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Reader 1" /></label>
        <button className="btn small" disabled={!name.trim()} onClick={add}>{t("rl_add")}</button>
      </div>
      {err && <div className="notice">{err}</div>}
      {made && (
        <div className="tm-link">
          <b>{t("dv_key_once")}</b>
          <code>x-device-id: {made.id}{"\n"}x-locker-key: {made.key}</code>
          <button className="btn small" onClick={() => { navigator.clipboard?.writeText(`x-device-id: ${made.id}\nx-locker-key: ${made.key}`); showToast(t("tm_copied")); }}>{t("copy")}</button>
        </div>
      )}
      {rows && rows.length > 0 && (
        <table className="rf-table">
          <thead><tr><th>{t("pl_name")}</th><th>ID</th><th>{t("pickup_point")}</th><th>{t("dv_seen")}</th><th></th></tr></thead>
          <tbody>{rows.map((d) => (
            <tr key={d.id} className={d.active ? "" : "dim"}><td>{d.name}</td><td><code>{d.id}</code></td><td>{pointName(d.point_id)}</td><td className="muted">{d.last_seen_at ? fmtStamp(d.last_seen_at, lang) : "—"}</td>
              <td>{d.active ? <button className="btn ghost small" onClick={() => api(`/admin/lockers/devices/${d.id}`, { method: "DELETE" }).then(load)}>{t("dv_disable")}</button> : <span className="meta">{t("pl_off")}</span>}</td></tr>
          ))}</tbody>
        </table>
      )}
    </section>
  );
}

export function AdminAuditLog() {
  const { t, lang } = useStore();
  const [rows, setRows] = useState<Audit[] | null>(null);
  const [entity, setEntity] = useState("");
  useEffect(() => { api<Audit[]>(`/admin/audit${entity ? `?entity=${entity}` : ""}`).then(setRows).catch(() => setRows([])); }, [entity]);
  return (
    <section id="audit" style={{ marginTop: 32 }}>
      <div className="section-head"><h2>{t("au_title")}</h2></div>
      <div className="chips">{["", "admin", "supplier", "owner", "order", "compartment"].map((e) => <button key={e} className={`chip ${entity === e ? "on" : ""}`} onClick={() => setEntity(e)}>{e || t("all")}</button>)}</div>
      {rows === null ? <p className="muted">{t("loading")}</p> : (
        <table className="rf-table au-table">
          <thead><tr><th>{t("ac_last")}</th><th>{t("au_who")}</th><th>{t("au_action")}</th><th>ID</th><th>{t("au_details")}</th></tr></thead>
          <tbody>{rows.slice(0, 150).map((r) => (
            <tr key={r.id}><td className="muted">{fmtStamp(r.created_at, lang)}</td><td>{r.actor_type}:{r.actor_id ?? "—"}</td><td><code>{r.action}</code>{r.status ? <span className="meta"> · {r.status}</span> : null}</td><td>{r.entity_id ?? "—"}</td>
              <td className="meta">{r.details ? JSON.stringify(r.details).slice(0, 140) : ""}</td></tr>
          ))}</tbody>
        </table>
      )}
    </section>
  );
}
