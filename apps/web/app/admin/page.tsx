"use client";

import { useEffect, useState } from "react";
import { formatPrice, pointById, regions, type L10n } from "@/lib/data";
import { fmtDay } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { api, apiEnabled, ApiError } from "@/lib/api";
import { SignIn } from "@/components/Telegram";
import { Icon } from "@/components/Icon";
import { PayoutForm, PayoutSummary, type MaskedPayout } from "@/components/PayoutForm";
import type { Key } from "@/lib/i18n";

type Pending = { id: string; name: string; phone: string | null; about: string | null; regions: string; username: string | null };
type Balance = { party_type: "platform" | "point_owner" | "supplier"; party_id: string; pending: number; paid_out: number; orders: number; name: string | null; point_name: L10n | null; payout: MaskedPayout };
type AdminPoint = { id: string; name: L10n; kind: string; cells: number; owner_name: string | null; owner_payout: MaskedPayout };
type AdminBooking = { id: number; point_id: string; day: string; cells: number; note: string; supplier: string };

/** Admin: partner applications, fees, money owed to each party, refrigerator owners, bot webhook. */
export default function AdminPage() {
  const { t, user, showToast } = useStore();
  const isAdmin = apiEnabled && user?.role === "admin";

  const webhook = async () => {
    const r = await api<{ ok: boolean; url: string }>("/admin/setup-webhook", { method: "POST" });
    showToast(r.ok ? `✓ ${r.url}` : "✗ setWebhook");
  };

  return (
    <div className="container">
      <div className="page-head" style={{ marginBottom: 20 }}><h1>{t("adm_title")}</h1></div>
      {!apiEnabled ? (
        <div className="notice">{t("api_off")}</div>
      ) : !user ? (
        <SignIn big />
      ) : !isAdmin ? (
        <div className="notice">{t("adm_forbidden")}</div>
      ) : (
        <>
          <button className="btn tg" onClick={webhook}><Icon name="send" size={18} /> {t("adm_webhook")}</button>
          <Applications />
          <Fees />
          <Balances />
          <Owners />
          <AdminBookings />
        </>
      )}
    </div>
  );
}

function Applications() {
  const { t, l } = useStore();
  const [list, setList] = useState<Pending[] | null>(null);
  const load = () => api<Pending[]>("/admin/suppliers?status=pending").then(setList).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  const decide = async (id: string, action: "approve" | "reject") => {
    await api(`/admin/suppliers/${id}/${action}`, { method: "POST" });
    load();
  };
  return (
    <section style={{ marginTop: 32 }}>
      <div className="section-head"><h2>{t("adm_pending")}</h2></div>
      {list === null ? <p className="muted">{t("loading")}</p> : list.length === 0 ? <p className="muted">{t("adm_none")}</p> : (
        <div className="orders">
          {list.map((s) => (
            <article key={s.id} className="order">
              <div className="order-head"><b>{s.name}</b>{s.username && <span className="meta">@{s.username}</span>}</div>
              {s.phone && <div className="meta"><Icon name="phone" size={14} />{s.phone}</div>}
              {s.about && <p className="muted">{s.about}</p>}
              <div className="meta"><Icon name="map" size={14} />{(JSON.parse(s.regions || "[]") as string[]).map((id) => { const r = regions.find((x) => x.id === id); return r ? l(r.name) : id; }).join(", ")}</div>
              <div className="order-foot">
                <span />
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn ghost small" onClick={() => decide(s.id, "reject")}>{t("adm_reject")}</button>
                  <button className="btn small" onClick={() => decide(s.id, "approve")}>{t("adm_approve")}</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function Fees() {
  const { t, showToast } = useStore();
  const [f, setF] = useState<{ platform: string; owner: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api<{ platformBp: number; pointOwnerBp: number }>("/admin/settings")
      .then((r) => setF({ platform: String(r.platformBp / 100), owner: String(r.pointOwnerBp / 100) }))
      .catch(() => {});
  }, []);
  const save = async () => {
    if (!f) return;
    setErr(null);
    const toBp = (s: string) => Math.round(Number(s.replace(",", ".")) * 100);
    try {
      await api("/admin/settings", { method: "PUT", body: { platformBp: toBp(f.platform), pointOwnerBp: toBp(f.owner) } });
      showToast(t("saved"));
    } catch (e) {
      setErr(e instanceof ApiError ? e.code : String(e));
    }
  };
  if (!f) return null;
  return (
    <section style={{ marginTop: 40 }}>
      <div className="section-head"><div><h2>{t("adm_fees")}</h2><p>{t("adm_fee_note")}</p></div></div>
      <form className="fees" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label>{t("adm_fee_platform")}<input inputMode="decimal" value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value })} /></label>
        <label>{t("adm_fee_owner")}<input inputMode="decimal" value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })} /></label>
        <button className="btn">{t("save")}</button>
      </form>
      {err && <div className="notice" style={{ marginTop: 10 }}>{err}</div>}
    </section>
  );
}

function Balances() {
  const { t, l, lang } = useStore();
  const [rows, setRows] = useState<Balance[] | null>(null);
  const load = () => api<Balance[]>("/admin/balances").then(setRows).catch(() => setRows([]));
  useEffect(() => { load(); }, []);
  const markPaid = async (r: Balance) => {
    await api("/admin/payouts/mark-paid", { body: { partyType: r.party_type, partyId: r.party_id } });
    load();
  };
  return (
    <section style={{ marginTop: 40 }}>
      <div className="section-head"><h2>{t("adm_balances")}</h2></div>
      {rows === null ? <p className="muted">{t("loading")}</p> : rows.length === 0 ? <p className="muted">{t("adm_no_balances")}</p> : (
        <table className="bal-table">
          <thead>
            <tr><th>{t("adm_party_supplier")} / {t("adm_party_point_owner")}</th><th>{t("po_tab")}</th><th className="num">{t("earn_pending")}</th><th className="num">{t("earn_paid")}</th><th /></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.party_type + r.party_id}>
                <td>
                  <span className="meta">{t(`adm_party_${r.party_type}` as Key)}</span><br />
                  <b>{r.party_type === "platform" ? "CakeOut" : r.party_type === "point_owner" ? `${r.point_name ? l(r.point_name) : r.party_id}${r.name ? ` — ${r.name}` : ""}` : r.name ?? r.party_id}</b>
                </td>
                <td>{r.payout ? <PayoutSummary p={r.payout} /> : r.party_type === "platform" ? "—" : <span className="meta">{t("adm_owner_none")} · {t("adm_unassigned")}</span>}</td>
                <td className="num"><b>{formatPrice(r.pending, lang)}</b></td>
                <td className="num">{formatPrice(r.paid_out, lang)}</td>
                <td>{r.pending > 0 && r.party_type !== "platform" && r.payout && r.payout.method !== "demo" && <button className="btn small" onClick={() => markPaid(r)}>{t("adm_mark_paid")}</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Owners() {
  const { t, l } = useStore();
  const [list, setList] = useState<AdminPoint[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const load = () => api<AdminPoint[]>("/admin/points").then(setList).catch(() => setList([]));
  useEffect(() => { load(); }, []);

  return (
    <section style={{ marginTop: 40 }}>
      <div className="section-head"><h2>{t("adm_owners")}</h2></div>
      {list === null ? <p className="muted">{t("loading")}</p> : (
        <div className="pd-list" style={{ maxWidth: "none" }}>
          {list.map((p) => (
            <div key={p.id}>
              <div className="mp-item" style={{ padding: 14 }}>
                <div className={`point-ico ${p.kind}`} style={{ width: 40, height: 40, borderRadius: 12, flexShrink: 0 }}><Icon name={p.kind === "locker" ? "locker" : "store"} size={20} /></div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b>{l(p.name)}</b>
                  {p.owner_name ? <span className="payout-summary">{p.owner_name} · <PayoutSummary p={p.owner_payout} /></span> : <span className="meta">{t("adm_owner_none")}</span>}
                </div>
                <label className="cap" title={t("bk_cells")}>
                  <Icon name="locker" size={15} />
                  <input inputMode="numeric" defaultValue={p.cells} aria-label={t("bk_cells")}
                    onBlur={async (e) => {
                      const v = Number(e.target.value);
                      if (Number.isInteger(v) && v !== p.cells) { await api(`/admin/points/${p.id}/capacity`, { method: "PUT", body: { cells: v } }); load(); }
                    }} />
                </label>
                <button className="btn ghost small" onClick={() => { setEditing(editing === p.id ? null : p.id); setName(p.owner_name ?? ""); }}>{p.owner_name ? t("po_change") : t("adm_owner_add")}</button>
              </div>
              {editing === p.id && (
                <div style={{ marginTop: 10 }}>
                  <PayoutForm
                    onSubmit={async (method, details) => {
                      try {
                        await api(`/admin/points/${p.id}/owner`, { method: "PUT", body: { name, method, details } });
                        setEditing(null);
                        load();
                        return null;
                      } catch (e) {
                        return e instanceof ApiError ? e.code : String(e);
                      }
                    }}
                  >
                    <label>{t("adm_owner_name")}<input required value={name} onChange={(e) => setName(e.target.value)} /></label>
                  </PayoutForm>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function AdminBookings() {
  const { t, l, lang } = useStore();
  const [rows, setRows] = useState<AdminBooking[] | null>(null);
  useEffect(() => { api<AdminBooking[]>("/admin/bookings").then(setRows).catch(() => setRows([])); }, []);
  const fmt = (d: string) => fmtDay(d, lang);
  return (
    <section style={{ marginTop: 40 }}>
      <div className="section-head"><h2>{t("bk_title")}</h2></div>
      {rows === null ? <p className="muted">{t("loading")}</p> : rows.length === 0 ? <p className="muted">{t("bk_none")}</p> : (
        <table className="bal-table">
          <thead><tr><th>{t("bk_day")}</th><th>{t("pickup_point")}</th><th>{t("adm_party_supplier")}</th><th className="num">{t("bk_cells")}</th></tr></thead>
          <tbody>
            {rows.map((b) => {
              const pt = pointById(b.point_id);
              return <tr key={b.id}><td>{fmt(b.day)}</td><td>{pt ? l(pt.name) : b.point_id}</td><td>{b.supplier}{b.note ? <span className="meta"> · {b.note}</span> : null}</td><td className="num"><b>{b.cells}</b></td></tr>;
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
