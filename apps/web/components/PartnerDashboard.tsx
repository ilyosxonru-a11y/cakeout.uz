"use client";

import { useEffect, useState } from "react";
import { categories, formatPrice, photoUrl, pointById, points, regions } from "@/lib/data";
import { useStore } from "@/lib/store";
import { fmtDay } from "@/lib/dates";
import { api, ApiError, loadCatalog, uploadPhoto, type ApiProduct, type ApiProviderLine, type ApiSupplier } from "@/lib/api";
import { Icon } from "./Icon";
import { fmtWeight, needsStock, VARIANTS, type Variant } from "@/lib/sale";
import { compositions } from "@/lib/composition";
import { fmtStamp } from "@/lib/dates";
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

type Txt = { uz: string; ru: string; en: string };
type Draft = {
  id?: string; reviewStatus?: string; category: string; name: Txt; description: Txt; price: string; weight: string; preorder: boolean;
  photos: string[]; stock: string; active: boolean;
  sellWhole: boolean; sellPortion: boolean; portionPrice: string; sellKg: boolean; kgPrice: string; shelfHours: string;
  ingredients: Txt; allergens: string[]; weightG: string; portions: string; kcal: string; protein: string; fat: string; carbs: string;
};
const emptyTxt = (): Txt => ({ uz: "", ru: "", en: "" });
const emptyDraft = (): Draft => ({
  category: "cakes", name: emptyTxt(), description: emptyTxt(), price: "", weight: "", preorder: false, photos: [], stock: "", active: true,
  sellWhole: true, sellPortion: false, portionPrice: "", sellKg: false, kgPrice: "", shelfHours: "48",
  ingredients: emptyTxt(), allergens: [], weightG: "", portions: "", kcal: "", protein: "", fat: "", carbs: "",
});
const ALLERGEN_IDS = ["gluten", "milk", "eggs", "nuts", "sesame"] as const;
const n = (s: string) => Number(s.replace(",", ".").replace(/[^\d.]/g, ""));

/** Menu: every new product (and any change to what it is) goes to CakeOut for approval first. */
export function MenuEditor() {
  const { t, l, lang, showToast } = useStore();
  const [items, setItems] = useState<ApiProduct[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const load = () => api<ApiProduct[]>("/provider/products").then(setItems).catch(() => setItems([]));
  useEffect(() => { load(); }, []);

  const addPhotos = async (files: FileList | null) => {
    if (!files || !draft) return;
    setErr(null);
    setUploading(true);
    let photos = [...draft.photos];
    try {
      for (const f of Array.from(files).slice(0, 5 - photos.length)) photos = [...photos, await uploadPhoto(f)];
    } catch (e) {
      setErr(e instanceof ApiError ? e.code : "bad_image_size");
    }
    setDraft((d) => (d ? { ...d, photos } : d));
    setUploading(false);
  };

  const save = async () => {
    if (!draft) return;
    setErr(null);
    const per100g = draft.kcal ? { kcal: n(draft.kcal), protein: n(draft.protein), fat: n(draft.fat), carbs: n(draft.carbs) } : null;
    const body = {
      category: draft.category, name: draft.name, description: draft.description, price: n(draft.price), weight: draft.weight || (draft.weightG ? `${draft.weightG} g` : ""),
      preorder: draft.preorder, photos: draft.photos, active: draft.active,
      sell_whole: draft.sellWhole, sell_portion: draft.sellPortion, portion_price: draft.sellPortion ? Math.round(n(draft.portionPrice)) : null,
      sell_kg: draft.sellKg, kg_price: draft.sellKg ? Math.round(n(draft.kgPrice)) : null,
      shelf_hours: Math.round(n(draft.shelfHours)) || 48,
      composition: { ingredients: draft.ingredients, allergens: draft.allergens, weightG: Math.round(n(draft.weightG)), portions: Math.round(n(draft.portions)), per100g },
    };
    try {
      if (draft.id) await api(`/provider/products/${draft.id}`, { method: "PATCH", body });
      else await api("/provider/products", { body });
      showToast(t("rv_submitted"));
      setDraft(null);
      await load();
      loadCatalog().catch(() => {});
    } catch (e) {
      setErr(e instanceof ApiError ? e.code : String(e));
    }
  };

  if (items === null) return <p className="muted">{t("loading")}</p>;

  if (draft) {
    const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
    const tx = (k: "name" | "description" | "ingredients", lg: keyof Txt) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ [k]: { ...draft[k], [lg]: e.target.value } } as Partial<Draft>);
    return (
      <form className="pd-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="rv-info"><Icon name="shield" size={18} /><span>{t("rv_info")}</span></div>

        <label>{t("ph_title")}</label>
        <div className="ph-grid">
          {draft.photos.map((ref, i) => (
            <div key={ref} className="ph-item">
              <img src={photoUrl(ref, 240, 240)} alt="" />
              {i === 0 && <span className="ph-main">{t("ph_main")}</span>}
              <button type="button" className="ph-x" aria-label={t("ph_remove")} onClick={() => set({ photos: draft.photos.filter((x) => x !== ref) })}><Icon name="close" size={14} /></button>
            </div>
          ))}
          {draft.photos.length < 5 && (
            <label className="ph-add">
              <input type="file" accept="image/*" multiple hidden onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
              <Icon name="plus" size={22} />
              <span>{uploading ? t("ph_uploading") : t("ph_add")}</span>
            </label>
          )}
        </div>
        <span className="meta">{t("ph_hint")}</span>

        <label>{t("pd_category")}
          <select value={draft.category} onChange={(e) => set({ category: e.target.value })}>
            {categories.map((c) => <option key={c.id} value={c.id}>{l(c.name)}</option>)}
          </select>
        </label>
        <div className="pd-grid">
          <label>{t("pd_name_uz")}<input required value={draft.name.uz} onChange={tx("name", "uz")} /></label>
          <label>{t("pd_name_ru")}<input value={draft.name.ru} onChange={tx("name", "ru")} /></label>
          <label>{t("pd_name_en")}<input value={draft.name.en} onChange={tx("name", "en")} /></label>
        </div>
        <div className="pd-grid two">
          <label>{t("pd_desc_uz")}<textarea required rows={3} value={draft.description.uz} onChange={tx("description", "uz")} /></label>
          <label>{t("pd_desc_ru")}<textarea rows={3} value={draft.description.ru} onChange={tx("description", "ru")} /></label>
        </div>

        <div className="mp-sub">{t("dt_title")}</div>
        <div className="pd-grid two">
          <label>{t("dt_ingr_uz")}<textarea required rows={2} value={draft.ingredients.uz} onChange={tx("ingredients", "uz")} placeholder="Un, tuxum, shakar, sariyog'…" /></label>
          <label>{t("dt_ingr_ru")}<textarea rows={2} value={draft.ingredients.ru} onChange={tx("ingredients", "ru")} /></label>
        </div>
        <div className="pd-grid">
          <label>{t("dt_weight_g")}<input required inputMode="numeric" value={draft.weightG} onChange={(e) => set({ weightG: e.target.value })} placeholder="1200" /></label>
          <label>{t("dt_portions")}<input required inputMode="numeric" value={draft.portions} onChange={(e) => set({ portions: e.target.value })} placeholder="10" /></label>
          <label>{t("pd_price")}<input required inputMode="numeric" value={draft.price} onChange={(e) => set({ price: e.target.value })} /></label>
        </div>
        <fieldset>
          <legend>{t("dt_allergens")}</legend>
          <div className="chips">
            {ALLERGEN_IDS.map((a) => {
              const on = draft.allergens.includes(a);
              // Functional update: quick taps on several allergens must not overwrite each other.
              return <button type="button" key={a} className={`chip ${on ? "on" : ""}`} onClick={() => setDraft((d) => d && ({ ...d, allergens: d.allergens.includes(a) ? d.allergens.filter((x) => x !== a) : [...d.allergens, a] }))}>{t(`a_${a}` as Key)}</button>;
            })}
          </div>
          <label className="so-sub" style={{ paddingLeft: 0 }}>{t("so_shelf")}
            <input required inputMode="numeric" value={draft.shelfHours} onChange={(e) => set({ shelfHours: e.target.value.replace(/\D/g, "") })} placeholder="48" />
            <span className="meta">{t("so_shelf_hint")}</span>
          </label>
        </fieldset>
        <details className="pd-more">
          <summary>{t("dt_nutrition")}</summary>
          <div className="pd-grid four">
            <label>{t("kcal")}<input inputMode="decimal" value={draft.kcal} onChange={(e) => set({ kcal: e.target.value })} /></label>
            <label>{t("protein")}<input inputMode="decimal" value={draft.protein} onChange={(e) => set({ protein: e.target.value })} /></label>
            <label>{t("fat")}<input inputMode="decimal" value={draft.fat} onChange={(e) => set({ fat: e.target.value })} /></label>
            <label>{t("carbs")}<input inputMode="decimal" value={draft.carbs} onChange={(e) => set({ carbs: e.target.value })} /></label>
          </div>
        </details>
        <fieldset className="so-box">
          <legend>{t("so_title")}</legend>
          <label className="check"><input type="checkbox" checked={draft.sellWhole} onChange={(e) => set({ sellWhole: e.target.checked })} /> {t("so_whole")}{draft.price && ` · ${formatPrice(n(draft.price), lang)}`}</label>
          <label className="check"><input type="checkbox" checked={draft.sellPortion} onChange={(e) => set({ sellPortion: e.target.checked })} /> {t("so_portion")}</label>
          {draft.sellPortion && (
            <label className="so-sub">{t("so_portion_price")}
              <input required inputMode="numeric" value={draft.portionPrice} onChange={(e) => set({ portionPrice: e.target.value })} placeholder="18000" />
              {n(draft.weightG) > 0 && n(draft.portions) > 1 && <span className="meta">{t("so_portion_w", { w: fmtWeight(Math.round(n(draft.weightG) / n(draft.portions)), lang), n: draft.portions })}</span>}
            </label>
          )}
          <label className="check"><input type="checkbox" checked={draft.sellKg} onChange={(e) => set({ sellKg: e.target.checked })} /> {t("so_kg")}</label>
          {draft.sellKg && (
            <label className="so-sub">{t("so_kg_price")}
              <input required inputMode="numeric" value={draft.kgPrice} onChange={(e) => set({ kgPrice: e.target.value })} placeholder="120000" />
            </label>
          )}
        </fieldset>
        <div className="pd-checks">
          <label className="check"><input type="checkbox" checked={draft.preorder} onChange={(e) => set({ preorder: e.target.checked })} /> {t("preorder")}</label>
          <label className="check"><input type="checkbox" checked={draft.active} onChange={(e) => set({ active: e.target.checked })} /> {t("pd_active")}</label>
        </div>
        {draft.id && draft.reviewStatus === "approved" && <div className="notice">{t("rv_resubmit_warn")}</div>}
        {err && <div className="notice">{t(`err_${err}` as Key) || err}</div>}
        <div className="pd-actions">
          <button type="button" className="btn ghost" onClick={() => setDraft(null)}>{t("cancel")}</button>
          <button className="btn" disabled={uploading}>{draft.id ? t("save") : t("rv_submit")}</button>
        </div>
      </form>
    );
  }

  return (
    <div className="pd-list">
      <div className="rv-info"><Icon name="shield" size={18} /><span>{t("rv_info")}</span></div>
      <button className="btn" onClick={() => setDraft(emptyDraft())}><Icon name="plus" size={18} /> {t("pd_add")}</button>
      {items.length === 0 && <p className="muted">{t("pd_no_products")}</p>}
      {items.map((p) => {
        const c = p.composition as (null | { ingredients?: Partial<Txt>; allergens?: string[]; weightG?: number; portions?: number; per100g?: { kcal: number; protein: number; fat: number; carbs: number } | null });
        const st = p.review_status ?? "approved";
        return (
          <div key={p.id} className={`mp-item ${p.active && st === "approved" ? "" : "dim"}`} style={{ alignItems: "flex-start" }}>
            <div className="mp-photo"><img src={photoUrl(p.photos?.[0] ?? p.photo, 120, 120)} alt="" width={60} height={60} /></div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <b>{l(p.name)}</b>
              <span className={`status rv-${st}`}>{t(`rv_${st}` as Key)}</span>
              <span className="meta">{p.active ? t("pd_active") : t("pd_hidden")}{c?.weightG ? ` · ${fmtWeight(c.weightG, lang)}` : ""}</span>
              <span className="mp-price">{p.sell_whole !== false && p.sell_whole !== 0 ? formatPrice(p.price, lang) : ""}
                {!!p.sell_portion && p.portion_price ? <span className="meta"> · {t("v_portion")} {formatPrice(p.portion_price, lang)}</span> : null}
                {!!p.sell_kg && p.kg_price ? <span className="meta"> · {t("per_kg", { p: formatPrice(p.kg_price, lang) })}</span> : null}
              </span>
              {!!p.ratings && <span className="meta">{t("pd_rating", { r: p.rating ?? 0, n: p.ratings })}</span>}
              {st === "rejected" && p.review_note && <span className="meta rv-note">💬 {t("rv_note")}: {p.review_note}</span>}
            </div>
            <button className="btn ghost small" onClick={() => setDraft({
              id: p.id, reviewStatus: st, category: p.category, name: { uz: p.name.uz, ru: p.name.ru ?? "", en: p.name.en ?? "" },
              description: { uz: p.description?.uz ?? "", ru: p.description?.ru ?? "", en: p.description?.en ?? "" },
              price: String(p.price), weight: p.weight, preorder: p.preorder, photos: p.photos?.length ? p.photos : [], stock: p.stock === null ? "" : String(p.stock), active: p.active,
              sellWhole: p.sell_whole === undefined ? true : !!p.sell_whole, sellPortion: !!p.sell_portion, portionPrice: p.portion_price ? String(p.portion_price) : "",
              sellKg: !!p.sell_kg, kgPrice: p.kg_price ? String(p.kg_price) : "", shelfHours: String(p.shelf_hours ?? 48),
              ingredients: { uz: c?.ingredients?.uz ?? "", ru: c?.ingredients?.ru ?? "", en: c?.ingredients?.en ?? "" }, allergens: c?.allergens ?? [],
              weightG: c?.weightG ? String(c.weightG) : "", portions: c?.portions ? String(c.portions) : "",
              kcal: c?.per100g ? String(c.per100g.kcal) : "", protein: c?.per100g ? String(c.per100g.protein) : "", fat: c?.per100g ? String(c.per100g.fat) : "", carbs: c?.per100g ? String(c.per100g.carbs) : "",
            })}>{t("edit")}</button>
          </div>
        );
      })}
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
            {ls[0].pickup_date && <div className="meta"><Icon name="clock" size={14} /><b>{t("pd_pickup_day", { d: fmtDay(ls[0].pickup_date, lang) })}</b></div>}
            <ul className="order-items">{ls.map((x) => <li key={x.product_id + x.variant}>{l(x.name)} · {t(`v_${x.variant ?? "whole"}` as Key)} · {x.variant === "kg" ? fmtWeight(x.qty * 100, lang) : `× ${x.qty}`}{x.refunded_qty ? <span className="meta"> · {t("rf_line_refunded", { n: x.variant === "kg" ? fmtWeight(x.refunded_qty * 100, lang) : x.refunded_qty })}</span> : null}</li>)}</ul>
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

type StockRow = { point_id: string; product_id: string; variant: Variant; qty: number; updated_at: string; best_before: string | null; expired: number };
/** UTC "YYYY-MM-DD HH:MM:SS" ↔ the <input type="datetime-local"> value in the device's time. */
const toLocalInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const sqlToDate = (s: string) => new Date(s.replace(" ", "T") + "Z");

/**
 * Load the fridge: after putting cakes into a refrigerator, the partner enters how many whole items,
 * ready-cut portions or kilograms are inside. Customers see exactly this as "left".
 */
export function FridgeStock({ supplier, staff = false }: { supplier: ApiSupplier; staff?: boolean }) {
  const { t, l, lang, showToast, refreshStock } = useStore();
  const myPoints = points.filter((p) => supplier.regions.includes(p.region));
  const [pointId, setPointId] = useState(myPoints[0]?.id ?? "");
  const [items, setItems] = useState<ApiProduct[] | null>(null);
  const [rows, setRows] = useState<StockRow[]>([]);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [dates, setDates] = useState<Record<string, string>>({}); // edited best-before (local input value)
  const [err, setErr] = useState<string | null>(null);
  const load = async () => {
    const [ps, st] = await Promise.all([api<ApiProduct[]>("/provider/products"), api<StockRow[]>("/provider/stock")]);
    setItems(ps.filter((p) => p.review_status === "approved" && p.active));
    setRows(st);
  };
  useEffect(() => { load().catch(() => setItems([])); }, []);

  if (items === null) return <p className="muted">{t("loading")}</p>;
  const rowOf = (pid: string, v: Variant) => rows.find((r) => r.point_id === pointId && r.product_id === pid && r.variant === v);
  const qtyOf = (pid: string, v: Variant) => rowOf(pid, v)?.qty ?? 0;
  const lines = items.flatMap((p) => {
    // Use the API product's own sale options (it may not be in the public catalog yet).
    const prod = { id: p.id, price: p.price, preorder: p.preorder } as Parameters<typeof needsStock>[0];
    const sold = (v: Variant) => v === "whole" ? p.sell_whole !== false && p.sell_whole !== 0 : v === "portion" ? !!p.sell_portion && !!p.portion_price : !!p.sell_kg && !!p.kg_price;
    return VARIANTS.filter((v) => sold(v) && needsStock(prod, v)).map((v) => ({ p, v }));
  });

  const save = async (pid: string, v: Variant, forceQty?: number) => {
    const k = `${pid}|${v}`;
    const raw = (edit[k] ?? String(v === "kg" ? qtyOf(pid, v) / 1000 : qtyOf(pid, v))).replace(",", ".");
    const qty = forceQty ?? (v === "kg" ? Math.round(Number(raw) * 1000) : Math.round(Number(raw)));
    if (!Number.isFinite(qty) || qty < 0) return;
    setErr(null);
    try {
      const bestBefore = forceQty === undefined && dates[k] ? new Date(dates[k]).toISOString() : undefined;
      await api("/provider/stock", { method: "PUT", body: { pointId, productId: pid, variant: v, qty, bestBefore } });
      setEdit((e) => { const n = { ...e }; delete n[k]; return n; });
      setDates((e) => { const n = { ...e }; delete n[k]; return n; });
      showToast(t("fs_saved"));
      await load();
      refreshStock();
    } catch (e) {
      setErr(e instanceof ApiError ? e.code : String(e));
    }
  };

  return (
    <section className="fs">
      <h2>{t("fs_title")}</h2>
      <p className="muted">{t("fs_hint")}</p>
      <div className="chips">
        {myPoints.map((p) => <button key={p.id} className={`chip ${pointId === p.id ? "on" : ""}`} onClick={() => setPointId(p.id)}>{l(p.name)}</button>)}
      </div>
      {!staff && <LowStockLimits />}
      {!lines.length && <p className="muted">{t("fs_none")}</p>}
      <div className="fs-list">
        {lines.map(({ p, v }) => {
          const k = `${p.id}|${v}`;
          const cur = qtyOf(p.id, v);
          const c = compositions[p.id] ?? (p.composition as { weightG?: number; portions?: number } | null);
          const unitW = v === "whole" ? c?.weightG : v === "portion" && c?.weightG && c?.portions ? Math.round(c.weightG / c.portions) : null;
          const shown = edit[k] ?? (v === "kg" ? String(cur / 1000) : String(cur));
          const row = rowOf(p.id, v);
          const expired = !!row?.expired && cur > 0;
          // Date field: the edited value, else the current load's date, else the default from shelf life.
          const dateVal = dates[k] ?? (row?.best_before && !expired ? toLocalInput(sqlToDate(row.best_before)) : toLocalInput(new Date(Date.now() + (p.shelf_hours ?? 48) * 3600_000)));
          const dirty = edit[k] !== undefined || dates[k] !== undefined || expired; // expired: saving restocks with the new date
          return (
            <div key={k} className={`fs-row ${expired ? "expired" : ""}`}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b>{l(p.name)}</b>
                <span className="meta">{t(`v_${v}` as Key)}{unitW ? ` · ${fmtWeight(unitW, lang)}` : ""} · {t("fs_now")}: {v === "kg" ? fmtWeight(cur, lang) : cur}</span>
                {expired ? <span className="meta fs-exp">{t("fs_expired")}</span>
                  : row?.best_before && cur > 0 ? <span className="meta">{t("fresh_until", { t: fmtStamp(row.best_before, lang) })}</span> : null}
              </div>
              <label className="fs-date-l"><span className="meta">{t("fs_best_before")}</span>
                <input className="fs-date" type="datetime-local" value={dateVal} min={toLocalInput(new Date())} onChange={(e) => setDates((x) => ({ ...x, [k]: e.target.value }))} />
              </label>
              <input className="fs-input" inputMode="decimal" value={shown} aria-label={t("qty")} onChange={(e) => setEdit((x) => ({ ...x, [k]: e.target.value }))} />
              <span className="fs-unit">{v === "kg" ? (lang === "ru" || lang === "cy" ? "кг" : "kg") : t("fs_pcs")}</span>
              <button className="btn small" disabled={!dirty} onClick={() => save(p.id, v)}>{t("save")}</button>
              {expired && <button className="btn ghost small" onClick={() => save(p.id, v, 0)}>{t("fs_collected")}</button>}
            </div>
          );
        })}
      </div>
      {err && <div className="notice">{t(`err_${err}` as Key) || err}</div>}
    </section>
  );
}

/** When the bot warns that a fridge is running low (per way of selling). */
function LowStockLimits() {
  const { t, showToast } = useStore();
  const [v, setV] = useState<{ whole: string; portion: string; kg: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    api<{ whole: number; portion: number; kgG: number }>("/provider/low-stock")
      .then((r) => setV({ whole: String(r.whole), portion: String(r.portion), kg: String(r.kgG / 1000) })).catch(() => {});
  }, []);
  if (!v) return null;
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => { setV({ ...v, [k]: e.target.value }); setDirty(true); };
  const save = async () => {
    try {
      await api("/provider/low-stock", { method: "PUT", body: { whole: Math.round(Number(v.whole)), portion: Math.round(Number(v.portion)), kgG: Math.round(Number(v.kg.replace(",", ".")) * 1000) } });
      setDirty(false);
      showToast(t("ls_saved"));
    } catch { showToast(t("err_bad_limits")); }
  };
  return (
    <div className="ls-box">
      <div className="ls-head"><b>{t("ls_title")}</b><span className="meta">{t("ls_hint")}</span></div>
      <div className="ls-fields">
        <label>{t("v_whole")} ≤<input inputMode="numeric" value={v.whole} onChange={set("whole")} /><span className="meta">{t("fs_pcs")}</span></label>
        <label>{t("v_portion")} ≤<input inputMode="numeric" value={v.portion} onChange={set("portion")} /><span className="meta">{t("fs_pcs")}</span></label>
        <label>{t("v_kg")} ≤<input inputMode="decimal" value={v.kg} onChange={set("kg")} /><span className="meta">kg</span></label>
        <button className="btn small" disabled={!dirty} onClick={save}>{t("save")}</button>
      </div>
    </div>
  );
}
