"use client";

import Link from "next/link";

import { useEffect, useState } from "react";
import { categories, formatPrice, photoUrl, pointById, regions, type L10n } from "@/lib/data";
import { fmtDay } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { api, apiEnabled, ApiError, type ApiProduct } from "@/lib/api";
import { SignIn } from "@/components/Telegram";
import { Icon } from "@/components/Icon";
import { PayoutForm, PayoutSummary, type MaskedPayout } from "@/components/PayoutForm";
import { MonthlyTable } from "@/components/MonthlyTable";
import { AdminRefunds } from "@/components/AdminRefunds";
import { AdminLowStock } from "@/components/AdminLowStock";
import { AdminDesign } from "@/components/AdminDesign";
import { AdminPilot } from "@/components/AdminPilot";
import { AdminFinance } from "@/components/AdminFinance";
import { AdminMetrics } from "@/components/AdminMetrics";
import { AdminAuditLog, AdminCustomers, AdminDevices, AdminOrders } from "@/components/AdminOps";
import { AdminDocuments, AdminRoles } from "@/components/AdminAccess";
import type { Key } from "@/lib/i18n";

type Pending = { id: string; name: string; phone: string | null; about: string | null; regions: string; username: string | null };
type Balance = { party_type: "platform" | "point_owner" | "supplier"; party_id: string; pending: number; paid_out: number; orders: number; name: string | null; point_name: L10n | null; payout: MaskedPayout };
type AdminPoint = {
  id: string; name: L10n; kind: string; cells: number; owner_name: string | null; owner_tg_id: number | null; owner_payout: MaskedPayout;
  contract_type: "percent" | "rent"; contract_fee_bp: number | null; rent_monthly: number | null; contract_start: string | null;
};
type ReportMonth = { month: string; orders: number; sales: number; platformIncome: number; ownerShares: number; rent: number; suppliers: number; net: number };
type AdminBooking = { id: number; point_id: string; day: string; cells: number; note: string; supplier: string };

/** Admin: partner applications, fees, money owed to each party, refrigerator owners, bot webhook. */
export default function AdminPage() {
  const { t, user, showToast } = useStore();
  const isAdmin = apiEnabled && user?.role === "admin";

  const webhook = async () => {
    const r = await api<{ ok: boolean; url: string; bot?: string; error?: string }>("/admin/setup-webhook", { method: "POST" });
    showToast(r.ok ? `✓ ${r.url}` : `✗ ${r.error ? `${r.error}: @${r.bot}` : "setWebhook"}`);
  };

  return (
    <div className="container">
      <div className="page-head" style={{ marginBottom: 20, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h1>{t("adm_title")}</h1>
        <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link href="/operator/" className="btn ghost small"><Icon name="locker" size={16} /> {t("op_title")}</Link>
          <Link href="/locker/" className="btn ghost small"><Icon name="ticket" size={16} /> {t("lk_title")}</Link>
        </span>
      </div>
      {!apiEnabled ? (
        <div className="notice">{t("api_off")}</div>
      ) : !user ? (
        <SignIn big />
      ) : !isAdmin ? (
        <div className="notice">{t("adm_forbidden")}</div>
      ) : (
        <>
          <button className="btn tg" onClick={webhook}><Icon name="send" size={18} /> {t("adm_webhook")}</button>
          <AdminPilot />
          <AdminDesign />
          <AdminMetrics />
          <Review />
          <AdminOrders />
          <AdminRefunds />
          <AdminLowStock />
          <Applications />
          <AdminDocuments />
          <AdminRoles />
          <AdminCustomers />
          <AdminDevices />
          <AdminAuditLog />
          <Fees />
          <AdminFinance />
          <Report />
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
  const { t, l, lang, showToast } = useStore();
  const [list, setList] = useState<AdminPoint[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [contractFor, setContractFor] = useState<string | null>(null);
  const [invite, setInvite] = useState<{ id: string; link: string } | null>(null);
  const [name, setName] = useState("");
  const load = () => api<AdminPoint[]>("/admin/points").then(setList).catch(() => setList([]));
  const makeInvite = async (id: string) => setInvite({ id, link: (await api<{ link: string }>(`/admin/points/${id}/invite`, { method: "POST" })).link });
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
                  <span className="meta">
                    {t("adm_contract")}: {p.contract_type === "rent" ? `${t("adm_c_rent")} ${formatPrice(p.rent_monthly ?? 0, lang)}` : `${t("adm_c_percent")} ${((p.contract_fee_bp ?? 100) / 100).toLocaleString("ru-RU")}%${p.contract_fee_bp == null ? "*" : ""}`}
                    {" · "}{p.owner_tg_id ? `✓ ${t("adm_linked")}` : t("adm_not_linked")}
                  </span>
                </div>
                <label className="cap" title={t("bk_cells")}>
                  <Icon name="locker" size={15} />
                  <input inputMode="numeric" defaultValue={p.cells} aria-label={t("bk_cells")}
                    onBlur={async (e) => {
                      const v = Number(e.target.value);
                      if (Number.isInteger(v) && v !== p.cells) { await api(`/admin/points/${p.id}/capacity`, { method: "PUT", body: { cells: v } }); load(); }
                    }} />
                </label>
                <div className="adm-actions">
                  <button className="btn ghost small" onClick={() => setContractFor(contractFor === p.id ? null : p.id)}>{t("adm_contract")}</button>
                  <button className="btn ghost small" onClick={() => makeInvite(p.id)}><Icon name="send" size={14} /> {t("adm_invite")}</button>
                  <button className="btn ghost small" onClick={() => { setEditing(editing === p.id ? null : p.id); setName(p.owner_name ?? ""); }}>{p.owner_name ? t("po_change") : t("adm_owner_add")}</button>
                </div>
              </div>
              {invite?.id === p.id && (
                <div className="invite-box">
                  <span className="meta">{t("adm_invite_hint")}</span>
                  <code>{invite.link}</code>
                  <button className="btn small" onClick={() => { navigator.clipboard?.writeText(invite.link); showToast(t("copied")); }}>{t("copy")}</button>
                </div>
              )}
              {contractFor === p.id && <ContractForm p={p} onDone={() => { setContractFor(null); load(); }} />}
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

function ContractForm({ p, onDone }: { p: AdminPoint; onDone: () => void }) {
  const { t } = useStore();
  const [type, setType] = useState<"percent" | "rent">(p.contract_type);
  const [pct, setPct] = useState(p.contract_fee_bp == null ? "" : String(p.contract_fee_bp / 100));
  const [rent, setRent] = useState(p.rent_monthly ? String(p.rent_monthly) : "");
  const [start, setStart] = useState(p.contract_start ?? new Date().toISOString().slice(0, 10));
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    setErr(null);
    try {
      await api(`/admin/points/${p.id}/contract`, { method: "PUT", body: {
        type, start,
        feeBp: type === "percent" && pct.trim() !== "" ? Math.round(Number(pct.replace(",", ".")) * 100) : null,
        rentMonthly: type === "rent" ? Number(rent.replace(/\D/g, "")) : null,
      } });
      onDone();
    } catch (e) { setErr(e instanceof ApiError ? e.code : String(e)); }
  };
  return (
    <form className="pd-form" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="seg" style={{ margin: 0 }}>
        <button type="button" className={type === "percent" ? "on" : ""} onClick={() => setType("percent")}>{t("adm_c_percent")}</button>
        <button type="button" className={type === "rent" ? "on" : ""} onClick={() => setType("rent")}>{t("adm_c_rent")}</button>
      </div>
      <div className="pd-grid two">
        {type === "percent"
          ? <label>{t("adm_c_pct")}<input inputMode="decimal" value={pct} placeholder="1" onChange={(e) => setPct(e.target.value)} /></label>
          : <label>{t("adm_c_amount")}<input required inputMode="numeric" value={rent} placeholder="1 500 000" onChange={(e) => setRent(e.target.value)} /></label>}
        <label>{t("adm_c_start")}<input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
      </div>
      {err && <div className="notice">{err}</div>}
      <div className="pd-actions"><button type="button" className="btn ghost" onClick={onDone}>{t("cancel")}</button><button className="btn">{t("save")}</button></div>
    </form>
  );
}

function Report() {
  const { t } = useStore();
  const [rows, setRows] = useState<ReportMonth[] | null>(null);
  useEffect(() => { api<ReportMonth[]>("/admin/report").then(setRows).catch(() => setRows([])); }, []);
  return (
    <section style={{ marginTop: 40 }}>
      <div className="section-head"><h2>{t("rep_title")}</h2></div>
      {rows === null ? <p className="muted">{t("loading")}</p> : (
        <MonthlyTable
          rows={rows}
          empty={t("mo_empty")}
          columns={[
            { key: "sales", label: t("ow_sales") },
            { key: "platformIncome", label: t("rep_platform") },
            { key: "ownerShares", label: t("rep_owner_shares"), muted: true },
            { key: "rent", label: t("rep_rent"), muted: true },
            { key: "suppliers", label: t("rep_suppliers"), muted: true },
            { key: "net", label: t("rep_net"), strong: true },
          ]}
        />
      )}
    </section>
  );
}

/** Every new or changed product waits here (and in the admin's Telegram) until approved or rejected. */
function Review() {
  const { t, l, lang, showToast } = useStore();
  const [list, setList] = useState<ApiProduct[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const load = () => api<ApiProduct[]>("/admin/products?status=pending").then(setList).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  const decide = async (id: string, action: "approve" | "reject") => {
    try {
      await api(`/admin/products/${id}/${action}`, { body: { note: notes[id] ?? "" } });
      showToast(action === "approve" ? `✅ ${t("rv_approved")}` : `✖️ ${t("rv_rejected")}`);
    } catch { /* already decided elsewhere (e.g. in Telegram) */ }
    load();
  };
  return (
    <section id="review" style={{ marginTop: 32 }}>
      <div className="section-head"><h2>{t("adm_review")}{list?.length ? ` · ${list.length}` : ""}</h2></div>
      {list === null ? <p className="muted">{t("loading")}</p> : list.length === 0 ? <p className="muted">{t("adm_review_none")}</p> : (
        <div className="pd-list" style={{ maxWidth: "none" }}>
          {list.map((p) => {
            const c = p.composition as null | { ingredients?: { uz?: string; ru?: string }; allergens?: string[]; weightG?: number; portions?: number; per100g?: { kcal: number; protein: number; fat: number; carbs: number } | null };
            const cat = categories.find((x) => x.id === p.category);
            return (
              <article key={p.id} className="rv-card">
                <div className="rv-gallery">{(p.photos ?? []).map((ref) => <a key={ref} href={photoUrl(ref, 1200)} target="_blank" rel="noopener"><img src={photoUrl(ref, 600)} alt="" /></a>)}</div>
                <div className="rv-body">
                  <span className="meta">{p.supplier} · {cat ? l(cat.name) : p.category}{p.preorder ? ` · ${t("preorder")}` : ""}</span>
                  <h3>{p.name.uz}{p.name.ru ? <span className="muted"> / {p.name.ru}</span> : null}</h3>
                  <b>{formatPrice(p.price, lang)} · {c?.weightG ?? "?"} g · {c?.portions ?? "?"} × {t("per_portion").replace(/^1 /, "")}</b>
                  {p.description?.uz && <p>{p.description.uz}</p>}
                  {c?.ingredients?.uz && <p className="muted"><b>{t("ingredients")}:</b> {c.ingredients.uz}</p>}
                  {!!c?.allergens?.length && <div className="allergens" style={{ marginTop: 0 }}>{c.allergens.map((a) => <span key={a} className="allergen">{t(`a_${a}` as Key)}</span>)}</div>}
                  {c?.per100g && <span className="meta">100 g: {c.per100g.kcal} {t("kcal")} · {t("protein")} {c.per100g.protein} · {t("fat")} {c.per100g.fat} · {t("carbs")} {c.per100g.carbs}</span>}
                  <textarea rows={2} placeholder={t("adm_reject_note")} value={notes[p.id] ?? ""} onChange={(e) => setNotes({ ...notes, [p.id]: e.target.value })} />
                  <div className="ov-actions">
                    <button className="btn small" onClick={() => decide(p.id, "approve")}>✅ {t("adm_approve")}</button>
                    <button className="btn ghost small" onClick={() => decide(p.id, "reject")}>✖️ {t("adm_reject")}</button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
