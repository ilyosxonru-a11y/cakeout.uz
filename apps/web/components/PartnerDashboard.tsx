"use client";

import { useEffect, useState } from "react";
import { categories, formatPrice, photoUrl, pointById, regions } from "@/lib/data";
import { useStore } from "@/lib/store";
import { api, ApiError, loadCatalog, type ApiProduct, type ApiProviderLine, type ApiSupplier } from "@/lib/api";
import { Icon } from "./Icon";
import { PayoutForm, PayoutSummary, type PayoutMethod } from "./PayoutForm";
import { MonthlyTable } from "./MonthlyTable";
import type { Key } from "@/lib/i18n";

/** Partner dashboard (signed-in, API enabled): apply → approval → connect payout account → menu and orders. */
export function PartnerDashboard() {
  const { t } = useStore();
  const [supplier, setSupplier] = useState<ApiSupplier | null | undefined>(undefined);
  const [tab, setTab] = useState<"menu" | "orders" | "payout">("orders");

  const refresh = () => api<{ supplier: ApiSupplier | null }>("/me").then((r) => setSupplier(r.supplier)).catch(() => setSupplier(null));
  useEffect(() => { refresh(); }, []);

  if (supplier === undefined) return <p className="muted">{t("loading")}</p>;
  if (!supplier) return <ApplyForm onDone={refresh} />;
  if (supplier.status !== "approved")
    return <div className="notice">{supplier.status === "pending" ? t("pd_pending") : t("pd_rejected")}</div>;

  // Required first step: products are only listed once money has somewhere to go.
  if (!supplier.payout_ready)
    return (
      <div className="pd">
        <div className="pd-gate">
          <Icon name="shield" size={28} />
          <div><h2>{t("po_need_t")}</h2><p className="muted">{t("po_need_d")}</p></div>
        </div>
        <PayoutForm onSubmit={savePayout(refresh)} />
      </div>
    );

  return (
    <div className="pd">
      <div className="pd-head">
        <h2>{supplier.name}</h2>
        <div className="seg pd-tabs">
          <button className={tab === "orders" ? "on" : ""} onClick={() => setTab("orders")}><Icon name="ticket" size={16} /> {t("pd_orders")}</button>
          <button className={tab === "menu" ? "on" : ""} onClick={() => setTab("menu")}><Icon name="chef" size={16} /> {t("pd_menu")}</button>
          <button className={tab === "payout" ? "on" : ""} onClick={() => setTab("payout")}><Icon name="shield" size={16} /> {t("po_tab")}</button>
        </div>
      </div>
      {tab === "menu" ? <MenuEditor /> : tab === "payout" ? <PayoutTab supplier={supplier} onChange={refresh} /> : <IncomingOrders />}
    </div>
  );
}

export function ApplyForm({ onDone }: { onDone: () => void }) {
  const { t, l } = useStore();
  const [f, setF] = useState({ name: "", phone: "+998 ", about: "", regions: [] as string[] });
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    setErr(null);
    try {
      // Don't send the "+998 " placeholder as a phone number.
      await api("/provider/apply", { body: { ...f, phone: f.phone.replace(/\D/g, "").length > 3 ? f.phone.trim() : undefined } });
      onDone();
    } catch (e) {
      setErr(e instanceof ApiError ? e.code : String(e));
    }
  };
  return (
    <form className="pd-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <h2>{t("pd_apply_t")}</h2>
      <label>{t("pd_name")}<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <label>{t("phone")}<input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
      <label>{t("pd_about")}<textarea rows={3} value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} /></label>
      <fieldset>
        <legend>{t("pd_regions")}</legend>
        <div className="chips">
          {regions.map((r) => {
            const on = f.regions.includes(r.id);
            return (
              <button type="button" key={r.id} className={`chip ${on ? "on" : ""}`}
                onClick={() => setF({ ...f, regions: on ? f.regions.filter((x) => x !== r.id) : [...f.regions, r.id] })}>
                {l(r.name)}
              </button>
            );
          })}
        </div>
      </fieldset>
      {err && <div className="notice">{err}</div>}
      <button className="btn" disabled={!f.name.trim() || !f.regions.length}>{t("pd_submit")}</button>
    </form>
  );
}

type Draft = { id?: string; category: string; name: { uz: string; ru: string; en: string }; description: { uz: string; ru: string; en: string }; price: string; weight: string; preorder: boolean; photo: string; stock: string; active: boolean };
const emptyDraft = (): Draft => ({ category: "cakes", name: { uz: "", ru: "", en: "" }, description: { uz: "", ru: "", en: "" }, price: "", weight: "", preorder: false, photo: "", stock: "", active: true });

export function MenuEditor() {
  const { t, l, lang } = useStore();
  const [items, setItems] = useState<ApiProduct[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = () => api<ApiProduct[]>("/provider/products").then(setItems).catch(() => setItems([]));
  useEffect(() => { load(); }, []);

  const save = async () => {
    if (!draft) return;
    setErr(null);
    const body = {
      category: draft.category, name: draft.name, description: draft.description, price: Number(draft.price.replace(/\D/g, "")),
      weight: draft.weight, preorder: draft.preorder, photo: draft.photo.trim(), stock: draft.stock === "" ? null : Number(draft.stock), active: draft.active,
    };
    try {
      if (draft.id) await api(`/provider/products/${draft.id}`, { method: "PATCH", body });
      else await api("/provider/products", { body });
      setDraft(null);
      await load();
      loadCatalog().catch(() => {}); // keep the public catalog in this tab fresh
    } catch (e) {
      setErr(e instanceof ApiError ? e.code : String(e));
    }
  };

  if (items === null) return <p className="muted">{t("loading")}</p>;
  if (draft) {
    const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
    return (
      <form className="pd-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label>{t("pd_category")}
          <select value={draft.category} onChange={(e) => set({ category: e.target.value })}>
            {categories.map((c) => <option key={c.id} value={c.id}>{l(c.name)}</option>)}
          </select>
        </label>
        <div className="pd-grid">
          <label>{t("pd_name_uz")}<input required value={draft.name.uz} onChange={(e) => set({ name: { ...draft.name, uz: e.target.value } })} /></label>
          <label>{t("pd_name_ru")}<input value={draft.name.ru} onChange={(e) => set({ name: { ...draft.name, ru: e.target.value } })} /></label>
          <label>{t("pd_name_en")}<input value={draft.name.en} onChange={(e) => set({ name: { ...draft.name, en: e.target.value } })} /></label>
        </div>
        <div className="pd-grid two">
          <label>{t("pd_desc_uz")}<textarea rows={2} value={draft.description.uz} onChange={(e) => set({ description: { ...draft.description, uz: e.target.value } })} /></label>
          <label>{t("pd_desc_ru")}<textarea rows={2} value={draft.description.ru} onChange={(e) => set({ description: { ...draft.description, ru: e.target.value } })} /></label>
        </div>
        <div className="pd-grid">
          <label>{t("pd_price")}<input required inputMode="numeric" value={draft.price} onChange={(e) => set({ price: e.target.value })} /></label>
          <label>{t("weight")}<input value={draft.weight} placeholder="1 kg" onChange={(e) => set({ weight: e.target.value })} /></label>
          <label>{t("pd_stock")}<input inputMode="numeric" value={draft.stock} onChange={(e) => set({ stock: e.target.value.replace(/\D/g, "") })} /></label>
        </div>
        <label>{t("pd_photo")}<input type="url" value={draft.photo} placeholder="https://…" onChange={(e) => set({ photo: e.target.value })} /></label>
        <div className="pd-checks">
          <label className="check"><input type="checkbox" checked={draft.preorder} onChange={(e) => set({ preorder: e.target.checked })} /> {t("preorder")}</label>
          <label className="check"><input type="checkbox" checked={draft.active} onChange={(e) => set({ active: e.target.checked })} /> {t("pd_active")}</label>
        </div>
        {err && <div className="notice">{err}</div>}
        <div className="pd-actions">
          <button type="button" className="btn ghost" onClick={() => setDraft(null)}>{t("cancel")}</button>
          <button className="btn">{t("save")}</button>
        </div>
      </form>
    );
  }

  return (
    <div className="pd-list">
      <button className="btn" onClick={() => setDraft(emptyDraft())}><Icon name="plus" size={18} /> {t("pd_add")}</button>
      {items.length === 0 && <p className="muted">{t("pd_no_products")}</p>}
      {items.map((p) => (
        <div key={p.id} className={`mp-item ${p.active ? "" : "dim"}`}>
          <div className="mp-photo"><img src={photoUrl(p.photo, 120, 120)} alt="" width={60} height={60} /></div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <b>{l(p.name)}</b>
            <span className="meta">{l(categories.find((c) => c.id === p.category)?.name ?? { uz: p.category, ru: p.category, en: p.category })} · {p.active ? t("pd_active") : t("pd_hidden")}{p.stock !== null ? ` · ${p.stock}` : ""}</span>
            <span className="mp-price">{formatPrice(p.price, lang)}</span>
          </div>
          <button className="btn ghost small" onClick={() => setDraft({
            id: p.id, category: p.category, name: { uz: p.name.uz, ru: p.name.ru ?? "", en: p.name.en ?? "" },
            description: { uz: p.description?.uz ?? "", ru: p.description?.ru ?? "", en: p.description?.en ?? "" },
            price: String(p.price), weight: p.weight, preorder: p.preorder, photo: p.photo, stock: p.stock === null ? "" : String(p.stock), active: p.active,
          })}>{t("edit")}</button>
        </div>
      ))}
    </div>
  );
}

const NEXT: Record<string, { status: string; label: Key; ghost?: boolean }[]> = {
  new: [{ status: "accepted", label: "act_accept" }, { status: "rejected", label: "act_reject", ghost: true }],
  accepted: [{ status: "ready", label: "act_ready" }],
  ready: [{ status: "handed_over", label: "act_handed" }],
};

export function IncomingOrders() {
  const { t, l, lang } = useStore();
  const [lines, setLines] = useState<ApiProviderLine[] | null>(null);
  const load = () => api<ApiProviderLine[]>("/provider/orders").then(setLines).catch(() => setLines([]));
  useEffect(() => {
    load();
    const timer = setInterval(load, 20000);
    return () => clearInterval(timer);
  }, []);

  const act = async (id: string, status: string) => {
    await api(`/provider/orders/${id}`, { method: "PATCH", body: { status } });
    load();
  };

  if (lines === null) return <p className="muted">{t("loading")}</p>;
  if (!lines.length) return <p className="muted">{t("pd_no_orders")}</p>;
  const byOrder = new Map<string, ApiProviderLine[]>();
  for (const x of lines) byOrder.set(x.id, [...(byOrder.get(x.id) ?? []), x]);

  return (
    <div className="orders">
      {[...byOrder.entries()].map(([id, ls]) => {
        const st = ls[0].supplier_status;
        const point = pointById(ls[0].point_id);
        return (
          <article key={id} className="order">
            <div className="order-head">
              <b>#{id}</b>
              <span className={`status ss-${st}`}>{t(`ss_${st}` as Key)}</span>
            </div>
            <div className="meta"><Icon name="pin" size={14} />{point ? l(point.name) : ls[0].point_id}</div>
            <ul className="order-items">{ls.map((x) => <li key={x.product_id}>{l(x.name)} × {x.qty}</li>)}</ul>
            <div className="order-foot">
              <b>{formatPrice(ls.reduce((a, x) => a + x.price * x.qty, 0), lang)}</b>
              <div style={{ display: "flex", gap: 8 }}>
                {(NEXT[st] ?? []).map((n) => (
                  <button key={n.status} className={`btn small ${n.ghost ? "ghost" : ""}`} onClick={() => act(id, n.status)}>{t(n.label)}</button>
                ))}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

export const savePayout = (after: () => void) => async (method: PayoutMethod, details: Record<string, string>) => {
  try {
    await api("/provider/payout", { method: "PUT", body: { method, details } });
    after();
    return null;
  } catch (e) {
    return e instanceof ApiError ? e.code : String(e);
  }
};

type SupplierMonth = { month: string; orders: number; sales: number; platformFee: number; ownerFee: number; net: number; paidOut: number };
type Earnings = { fees: { platformBp: number; pointOwnerBp: number }; pending?: { amount: number; orders: number }; paid_out?: { amount: number; orders: number } };

export function PayoutTab({ supplier, onChange }: { supplier: ApiSupplier; onChange: () => void }) {
  const { t, lang } = useStore();
  const [editing, setEditing] = useState(false);
  const [e, setE] = useState<Earnings | null>(null);
  const [months, setMonths] = useState<SupplierMonth[]>([]);
  useEffect(() => {
    api<Earnings>("/provider/earnings").then(setE).catch(() => {});
    api<SupplierMonth[]>("/provider/monthly").then(setMonths).catch(() => {});
  }, []);
  const pct = (bp: number) => (bp / 100).toLocaleString("ru-RU", { maximumFractionDigits: 2 });

  return (
    <div className="pd-list">
      {e && (
        <div className="earn">
          <div className="earn-card"><span>{t("earn_pending")}</span><b>{formatPrice(e.pending?.amount ?? 0, lang)}</b></div>
          <div className="earn-card"><span>{t("earn_paid")}</span><b>{formatPrice(e.paid_out?.amount ?? 0, lang)}</b></div>
          <p className="muted earn-rule">{t("earn_rule", { p: pct(e.fees.platformBp), o: pct(e.fees.pointOwnerBp) })}</p>
        </div>
      )}
      <div className="mp-sub" style={{ marginTop: 6 }}>{t("mo_title")}</div>
      <MonthlyTable
        rows={months}
        empty={t("mo_empty")}
        columns={[
          { key: "sales", label: t("ow_sales") },
          { key: "platformFee", label: t("mo_fee_cakeout"), muted: true },
          { key: "ownerFee", label: t("mo_fee_owner"), muted: true },
          { key: "net", label: t("mo_net"), strong: true },
          { key: "paidOut", label: t("ow_paid") },
        ]}
      />
      {editing ? (
        <PayoutForm onSubmit={savePayout(() => { setEditing(false); onChange(); })} />
      ) : (
        <div className="mp-item" style={{ padding: 16 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <span className="meta">{t("po_connected")}</span>
            <PayoutSummary p={supplier.payout} />
          </div>
          <button className="btn ghost small" onClick={() => setEditing(true)}>{t("po_change")}</button>
        </div>
      )}
    </div>
  );
}
