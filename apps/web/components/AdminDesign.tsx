"use client";

// Admin → App design: change the customer app's look, sections, features and texts, see it at once, then publish.
// What can be changed is listed in apps/web/customer/config.ts and texts.ts; new entries there appear here by themselves.
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { toCyrillic } from "@/lib/translit";
import type { L10n } from "@/lib/data";
import { useStore } from "@/lib/store";
import { BRANDS, FEATURES, FONTS, HOME, merge, type Saved } from "@/customer/config";
import { TEXTS, type TextKey } from "@/customer/texts";
import { Icon } from "./Icon";

type Reply = { config: Saved; canUndo: boolean };
const LANG3 = ["uz", "ru", "en"] as const;

export function AdminDesign() {
  const { t, l, showToast } = useStore();
  const [live, setLive] = useState<Reply | null>(null);
  const [d, setD] = useState<Saved>({});
  const [find, setFind] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const take = (r: Reply) => { setLive(r); setD(r.config); setErr(null); };
  useEffect(() => { api<Reply>("/admin/app-config").then(take).catch(() => {}); }, []);

  // The preview is the real app in a frame; it repaints with every change before anything is published.
  const draft = useRef(d);
  draft.current = d;
  const show = () => frame.current?.contentWindow?.postMessage({ type: "co-design", config: draft.current }, window.location.origin);
  // biome-ignore lint/correctness/useExhaustiveDependencies: repaint the preview when the draft changes
  useEffect(show, [d]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: listen once for "the preview is ready"
  useEffect(() => {
    const ready = (e: MessageEvent) => { if (e.origin === window.location.origin && e.data?.type === "co-design-ready") show(); };
    window.addEventListener("message", ready);
    return () => window.removeEventListener("message", ready);
  }, []);

  if (!live) return null;
  const c = merge(d), dirty = JSON.stringify(d) !== JSON.stringify(live.config);
  const theme = (x: Saved["theme"]) => setD({ ...d, theme: { ...d.theme, ...x } });
  const send = async (path: string, method: string, body?: Saved) => {
    setBusy(true);
    try { take(await api<Reply>(path, { method, body })); showToast(t("saved")); } catch (e) {
      const code = e instanceof ApiError ? e.code : String(e);
      setErr(code === "colour_too_light" ? t("ad_light") : t("ad_bad", { e: code }));
    } finally { setBusy(false); }
  };
  const move = (i: number, by: number) => { const h = [...c.home]; [h[i], h[i + by]] = [h[i + by], h[i]]; setD({ ...d, home: h }); };
  const q = find.trim().toLowerCase(), changed = Object.keys(c.texts) as TextKey[];
  const keys = (Object.keys(TEXTS) as TextKey[]).filter((k) => (q ? Object.values(TEXTS[k]).concat(toCyrillic(TEXTS[k].uz), Object.values(c.texts[k] ?? {})).some((x) => x.toLowerCase().includes(q)) : changed.includes(k))).slice(0, 12);
  const setText = (k: TextKey, v: L10n | null) => { const all = { ...d.texts }; if (v) all[k] = v; else delete all[k]; setD({ ...d, texts: all }); };

  return (
    <section id="design" style={{ marginTop: 32 }}>
      <div className="section-head"><div><h2>{t("ad_title")}</h2><p>{t("ad_sub")}</p></div></div>
      <div className="ad-design">
        <div className="ad-form">
          <h3>{t("ad_colour")}</h3>
          <div className="ad-row">
            {BRANDS.map((b) => <button key={b} className="ad-swatch" aria-label={b} aria-pressed={c.theme.brand === b} style={{ background: b }} onClick={() => theme({ brand: b })} />)}
            <input type="color" value={c.theme.brand} aria-label={t("ad_colour")} onChange={(e) => theme({ brand: e.target.value })} />
          </div>
          <h3>{t("ad_radius")}</h3>
          <input type="range" min={0} max={28} value={c.theme.radius} aria-label={t("ad_radius")} onChange={(e) => theme({ radius: Number(e.target.value) })} />
          <h3>{t("ad_font")}</h3>
          <div className="ad-row">{FONTS.map((f) => <button key={f.id} className={`btn small ${c.theme.font === f.id ? "" : "ghost"}`} aria-pressed={c.theme.font === f.id} style={{ fontFamily: f.css }} onClick={() => theme({ font: f.id })}>{f.name}</button>)}</div>

          <h3>{t("ad_home")}</h3>
          <ul className="ad-list">{c.home.map((h, i) => (
            <li key={h.id}>
              <label><input type="checkbox" checked={h.on} onChange={(e) => setD({ ...d, home: c.home.map((x) => (x.id === h.id ? { ...x, on: e.target.checked } : x)) })} /> {l(HOME.find((x) => x.id === h.id)!.label)}</label>
              <button className="icon-btn up" disabled={!i} aria-label={`${t("ad_up")}: ${l(HOME.find((x) => x.id === h.id)!.label)}`} onClick={() => move(i, -1)}><Icon name="arrow" size={16} /></button>
              <button className="icon-btn down" disabled={i === c.home.length - 1} aria-label={`${t("ad_down")}: ${l(HOME.find((x) => x.id === h.id)!.label)}`} onClick={() => move(i, 1)}><Icon name="arrow" size={16} /></button>
            </li>
          ))}</ul>

          <h3>{t("ad_features")}</h3>
          <ul className="ad-list">{FEATURES.map((f) => <li key={f.id}><label><input type="checkbox" checked={c.features[f.id]} onChange={(e) => setD({ ...d, features: { ...d.features, [f.id]: e.target.checked } })} /> {l(f.label)}</label></li>)}</ul>

          <h3>{t("ad_notice")}</h3>
          <div className="ad-text">
            <label><input type="checkbox" checked={c.notice.on} onChange={(e) => setD({ ...d, notice: { ...c.notice, on: e.target.checked } })} /> {t("ad_notice_on")}</label>
            {LANG3.map((g) => <input key={g} maxLength={200} placeholder={g.toUpperCase()} aria-label={`${t("ad_notice")} ${g}`} value={c.notice.text[g]} onChange={(e) => setD({ ...d, notice: { ...c.notice, text: { ...c.notice.text, [g]: e.target.value } } })} />)}
          </div>

          <h3>{t("ad_texts")}</h3>
          <div className="ad-text"><input type="search" value={find} placeholder={t("ad_find")} aria-label={t("ad_find")} onChange={(e) => setFind(e.target.value)} />{!!changed.length && <span className="meta">{t("ad_changed", { n: changed.length })}</span>}</div>
          {keys.map((k) => { const v = c.texts[k] ?? TEXTS[k]; return (
            <div key={k} className="ad-text">
              {LANG3.map((g) => <input key={g} maxLength={200} aria-label={`${TEXTS[k].en} ${g}`} value={v[g]} onChange={(e) => setText(k, { uz: v.uz, ru: v.ru, en: v.en, [g]: e.target.value })} />)}
              {c.texts[k] && <button className="link-btn" onClick={() => setText(k, null)}>{t("ad_default")}</button>}
            </div>
          ); })}
        </div>
        <div className="ad-preview"><h3>{t("ad_preview")}</h3><iframe ref={frame} src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/app/?preview=1`} title={t("ad_preview")} /></div>
      </div>
      {err && <div className="notice" role="alert" style={{ marginTop: 12 }}>{err}</div>}
      <div className="ad-save">
        <button className="btn" disabled={!dirty || busy} onClick={() => send("/admin/app-config", "PUT", d)}>{t("ad_publish")}</button>
        {dirty ? <><span className="meta">{t("ad_dirty")}</span><button className="btn ghost" onClick={() => { setD(live.config); setErr(null); }}>{t("cancel")}</button></>
          : <><button className="btn ghost" disabled={!live.canUndo || busy} onClick={() => send("/admin/app-config/undo", "POST")}>{t("ad_undo")}</button><button className="btn ghost" disabled={JSON.stringify(d) === "{}"} onClick={() => setD({})}>{t("ad_reset")}</button></>}
      </div>
    </section>
  );
}
