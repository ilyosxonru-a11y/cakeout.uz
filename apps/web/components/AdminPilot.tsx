"use client";

// Admin → Pilot setup: readiness checklist, the sample-catalog switch, and real fridges
// (add / edit / switch off) with a map to pick the exact spot.
import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { Map as LMap, Marker } from "leaflet";
import { loadCatalog, api, ApiError } from "@/lib/api";
import { regions, type L10n } from "@/lib/data";
import { useStore } from "@/lib/store";
import { Icon } from "./Icon";
import { FridgeSticker } from "./FridgeSticker";
import type { Key } from "@/lib/i18n";

type Status = { demoCatalog: boolean; demoPayments?: boolean; realPoints: number; realPointsOwned: number; realSuppliers: number; realProducts: number; realStock: number; paidOrders: number };
type APoint = { id: string; name: L10n; address: L10n | null; region_id: string; kind: "locker" | "kiosk"; lat: number; lng: number; hours: string; cells: number; active: number; is_demo: number; owner_name: string | null; load_code: string | null };
type Form = { id?: string; nameUz: string; nameRu: string; nameEn: string; addrUz: string; addrRu: string; region: string; kind: "locker" | "kiosk"; lat: string; lng: string; hours: string; cells: string; active: boolean };

const emptyForm = (): Form => ({ nameUz: "", nameRu: "", nameEn: "", addrUz: "", addrRu: "", region: "tashkent", kind: "locker", lat: "", lng: "", hours: "08:00–22:00", cells: "16", active: true });

export function AdminPilot() {
  const { t, l, showToast, setPointId } = useStore();
  const [st, setSt] = useState<Status | null>(null);
  const [pts, setPts] = useState<APoint[] | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const [showDemo, setShowDemo] = useState(false);
  const [sticker, setSticker] = useState<string | null>(null);
  const load = async () => {
    const [s, p] = await Promise.all([api<Status>("/admin/pilot"), api<APoint[]>("/admin/points")]);
    setSt(s); setPts(p);
  };
  useEffect(() => { load().catch(() => {}); }, []);
  const refreshSite = () => loadCatalog().catch(() => {});

  const toggleDemo = async (on: boolean) => {
    const s = await api<Status>("/admin/pilot", { method: "PUT", body: { demoCatalog: on } });
    setSt(s); setConfirmOff(false);
    setPointId(null); // the chosen point may have just been hidden
    showToast(on ? t("pl_demo_shown") : t("pl_demo_hidden"));
    await load(); refreshSite();
  };

  const newCode = async (id: string) => {
    try {
      const { code } = await api<{ code: string }>(`/admin/points/${id}/load-code`, { method: "POST" });
      setPts((all) => (all ?? []).map((p) => (p.id === id ? { ...p, load_code: code } : p)));
      setSticker(id);
      showToast(t("stk_done"));
    } catch (e) { showToast(t(`err_${e instanceof ApiError ? e.code : "x"}` as Key)); }
  };

  if (!st || !pts) return null;
  const checks: { ok: boolean; label: Key; n?: number }[] = [
    { ok: st.realPoints > 0, label: "pl_c_points", n: st.realPoints },
    { ok: st.realPoints > 0 && st.realPointsOwned === st.realPoints, label: "pl_c_owners", n: st.realPointsOwned },
    { ok: st.realSuppliers > 0, label: "pl_c_suppliers", n: st.realSuppliers },
    { ok: st.realProducts > 0, label: "pl_c_products", n: st.realProducts },
    { ok: st.realStock > 0, label: "pl_c_stock", n: st.realStock },
    { ok: !st.demoCatalog, label: "pl_c_demo" },
    // Demo payments approve orders for free: must be off (real merchant tokens set) before real customers.
    { ok: !st.demoPayments, label: "pl_c_payments" },
  ];
  const real = pts.filter((p) => !p.is_demo);
  const demo = pts.filter((p) => p.is_demo);
  const regionName = (id: string) => { const r = regions.find((x) => x.id === id); return r ? l(r.name) : id; };

  return (
    <section id="pilot" style={{ marginTop: 32 }}>
      <div className="section-head"><h2>{t("pl_title")}</h2></div>
      <div className="pl-grid">
        <div className="pl-card">
          <b>{t("pl_ready")}</b>
          <ul className="pl-checks">
            {checks.map((c) => (
              <li key={c.label} className={c.ok ? "ok" : ""}>
                <span className="pl-dot">{c.ok ? <Icon name="check" size={12} /> : null}</span>
                {t(c.label)}{c.n !== undefined ? <span className="meta"> · {c.n}</span> : null}
              </li>
            ))}
          </ul>
        </div>
        <div className={`pl-card ${st.demoCatalog ? "demo-on" : ""}`}>
          <b>{t("pl_demo_title")}</b>
          <p className="meta" style={{ margin: "4px 0 10px" }}>{st.demoCatalog ? t("pl_demo_on_text") : t("pl_demo_off_text")}</p>
          {st.demoCatalog ? (
            confirmOff ? (
              <div className="rf-confirm">
                <span className="meta">{st.realPoints === 0 ? t("pl_demo_warn_empty") : t("pl_demo_confirm")}</span>
                <button className="btn small" onClick={() => toggleDemo(false)}>{t("pl_demo_hide")}</button>
                <button className="btn ghost small" onClick={() => setConfirmOff(false)}>{t("cancel")}</button>
              </div>
            ) : <button className="btn small" onClick={() => setConfirmOff(true)}>{t("pl_demo_hide")}</button>
          ) : <button className="btn ghost small" onClick={() => toggleDemo(true)}>{t("pl_demo_show")}</button>}
        </div>
      </div>

      <div className="pl-head">
        <h3 className="rf-h" style={{ margin: 0 }}>{t("pl_fridges")}</h3>
        {!form && <button className="btn small" onClick={() => setForm(emptyForm())}><Icon name="plus" size={16} /> {t("pl_add")}</button>}
      </div>
      {form && <PointForm form={form} setForm={setForm} onSaved={async (msg) => { setForm(null); showToast(msg); await load(); refreshSite(); }} />}
      {real.length === 0 && !form && <p className="muted">{t("pl_none")}</p>}
      <div className="pl-list">
        {[...real, ...(showDemo ? demo : [])].map((p) => (
          <div key={p.id} className={`fs-row ${p.active ? "" : "dim"}`}>
            <span className={`point-ico ${p.kind}`}><Icon name={p.kind === "locker" ? "locker" : "store"} size={18} /></span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <b>{l(p.name)}</b> {p.is_demo ? <span className="stock-note out">{t("pl_sample")}</span> : null} {!p.active && <span className="stock-note out">{t("pl_off")}</span>}
              <span className="meta" style={{ display: "block" }}>{regionName(p.region_id)} · {p.address ? l(p.address) : ""} · {p.hours} · {p.cells} {t("pl_cells")}{p.owner_name ? ` · ${p.owner_name}` : ` · ${t("pl_no_owner")}`}</span>
            </div>
            <button className="btn ghost small" aria-expanded={sticker === p.id} onClick={() => (sticker === p.id ? setSticker(null) : p.load_code ? setSticker(p.id) : newCode(p.id))}>{t("stk_open")}</button>
            {!p.is_demo && <button className="btn ghost small" onClick={() => setForm({
              id: p.id, nameUz: p.name.uz, nameRu: p.name.ru ?? "", nameEn: p.name.en ?? "", addrUz: p.address?.uz ?? "", addrRu: p.address?.ru ?? "",
              region: p.region_id, kind: p.kind, lat: String(p.lat), lng: String(p.lng), hours: p.hours, cells: String(p.cells), active: !!p.active,
            })}>{t("edit")}</button>}
            {sticker === p.id && p.load_code && <FridgeSticker id={p.id} name={l(p.name)} code={p.load_code} renew={() => newCode(p.id)} />}
          </div>
        ))}
      </div>
      {demo.length > 0 && <button className="link-btn" onClick={() => setShowDemo((v) => !v)}>{showDemo ? t("pl_hide_samples") : t("pl_show_samples", { n: demo.length })}</button>}
    </section>
  );
}

function PointForm({ form, setForm, onSaved }: { form: Form; setForm: (f: Form | null) => void; onSaved: (msg: string) => void }) {
  const { t, l, showToast } = useStore();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newRegion, setNewRegion] = useState<string | null>(null);
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });
  const inp = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => set({ [k]: e.target.value } as Partial<Form>);

  const save = async () => {
    setBusy(true); setErr(null);
    const body = {
      name: { uz: form.nameUz, ru: form.nameRu, en: form.nameEn }, address: { uz: form.addrUz, ru: form.addrRu },
      region: form.region, kind: form.kind, lat: Number(form.lat), lng: Number(form.lng), hours: form.hours, cells: Math.round(Number(form.cells)), active: form.active,
    };
    try {
      if (form.id) await api(`/admin/points/${form.id}`, { method: "PATCH", body });
      else await api("/admin/points", { body });
      onSaved(form.id ? t("pl_saved") : t("pl_added"));
    } catch (e) {
      setErr(t(`err_${e instanceof ApiError ? e.code : "x"}` as Key));
    } finally { setBusy(false); }
  };
  const addRegion = async () => {
    try {
      const r = await api<{ id: string }>("/admin/regions", { body: { name: { uz: newRegion } } });
      await loadCatalog();
      set({ region: r.id }); setNewRegion(null); showToast(t("pl_region_added"));
    } catch (e) { setErr(t(`err_${e instanceof ApiError ? e.code : "x"}` as Key)); }
  };

  return (
    <form className="pd-form pl-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="pd-grid">
        <label>{t("pl_name")} (uz)<input required value={form.nameUz} onChange={inp("nameUz")} placeholder="Novza metro" /></label>
        <label>{t("pl_name")} (ru)<input value={form.nameRu} onChange={inp("nameRu")} placeholder="Метро Новза" /></label>
        <label>{t("pl_name")} (en)<input value={form.nameEn} onChange={inp("nameEn")} placeholder="Novza metro" /></label>
      </div>
      <div className="pd-grid two">
        <label>{t("pl_address")} (uz)<input required value={form.addrUz} onChange={inp("addrUz")} placeholder="Chilonzor tumani, metro chiqishi" /></label>
        <label>{t("pl_address")} (ru)<input value={form.addrRu} onChange={inp("addrRu")} /></label>
      </div>
      <div className="pd-grid four">
        <label>{t("pl_region")}
          {newRegion === null ? (
            <select value={form.region} onChange={(e) => (e.target.value === "__new" ? setNewRegion("") : set({ region: e.target.value }))}>
              {regions.map((r) => <option key={r.id} value={r.id}>{l(r.name)}</option>)}
              <option value="__new">+ {t("pl_new_region")}</option>
            </select>
          ) : (
            <span style={{ display: "flex", gap: 6 }}>
              <input autoFocus value={newRegion} onChange={(e) => setNewRegion(e.target.value)} placeholder="Andijon" />
              <button type="button" className="btn small" disabled={newRegion.trim().length < 2} onClick={addRegion}>{t("save")}</button>
            </span>
          )}
        </label>
        <label>{t("pl_kind")}
          <select value={form.kind} onChange={inp("kind")}><option value="locker">{t("locker")}</option><option value="kiosk">{t("kiosk")}</option></select>
        </label>
        <label>{t("open_hours")}<input required value={form.hours} onChange={inp("hours")} placeholder="08:00–22:00" /></label>
        <label>{t("pl_cells_label")}<input required inputMode="numeric" value={form.cells} onChange={inp("cells")} /></label>
      </div>
      <div className="pl-loc">
        <span className="meta">{t("pl_pick")}</span>
        <LocationPicker lat={Number(form.lat) || null} lng={Number(form.lng) || null} onPick={(lat, lng) => set({ lat: lat.toFixed(6), lng: lng.toFixed(6) })} />
        <div className="pd-grid two">
          <label>{t("pl_lat")}<input required inputMode="decimal" value={form.lat} onChange={inp("lat")} placeholder="41.2925" /></label>
          <label>{t("pl_lng")}<input required inputMode="decimal" value={form.lng} onChange={inp("lng")} placeholder="69.2236" /></label>
        </div>
      </div>
      <label className="check"><input type="checkbox" checked={form.active} onChange={(e) => set({ active: e.target.checked })} /> {t("pl_active")}</label>
      {err && <div className="notice">{err}</div>}
      <div className="pd-actions">
        <button type="button" className="btn ghost" onClick={() => setForm(null)}>{t("cancel")}</button>
        <button className="btn" disabled={busy}>{form.id ? t("save") : t("pl_add")}</button>
      </div>
    </form>
  );
}

/** Small map: click to drop the fridge's pin (Tashkent by default). */
function LocationPicker({ lat, lng, onPick }: { lat: number | null; lng: number | null; onPick: (lat: number, lng: number) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const pin = useRef<Marker | null>(null);
  const L = useRef<typeof import("leaflet") | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    import("leaflet").then((leaflet) => {
      if (cancelled || !el.current || map.current) return;
      L.current = leaflet;
      const m = leaflet.map(el.current, { scrollWheelZoom: false }).setView(lat && lng ? [lat, lng] : [41.311, 69.28], lat && lng ? 16 : 12);
      leaflet.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>', maxZoom: 19 }).addTo(m);
      m.on("click", (e) => pickRef.current(e.latlng.lat, e.latlng.lng));
      map.current = m;
      setReady(true);
    });
    return () => { cancelled = true; map.current?.remove(); map.current = null; pin.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the pin where the form says.
  useEffect(() => {
    const m = map.current, leaflet = L.current;
    if (!m || !leaflet) return;
    if (lat === null || lng === null) { pin.current?.remove(); pin.current = null; return; }
    const icon = leaflet.divIcon({ className: "", html: '<div class="pl-pin"></div>', iconSize: [22, 22], iconAnchor: [11, 11] });
    if (pin.current) pin.current.setLatLng([lat, lng]);
    else pin.current = leaflet.marker([lat, lng], { icon }).addTo(m);
  }, [lat, lng, ready]);

  return <div ref={el} className="pl-map" />;
}
