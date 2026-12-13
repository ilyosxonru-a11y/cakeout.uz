"use client";

// Customer profile: who you are (from Telegram), an optional phone, the language for bot messages,
// and shortcuts to every app this account can use.
import Link from "next/link";
import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { api, apiEnabled, ApiError } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { SignIn } from "@/components/Telegram";
import type { Key } from "@/lib/i18n";

type Me = { user: { tg_id: number; first_name: string; last_name: string | null; username: string | null; phone: string | null; lang: string; role: string };
  supplier: { name: string } | null; staffOf: { name: string } | null; owner: { points: number } | null; superAdmin?: boolean; roles?: { role: string; point_id: string | null }[] };

export default function ProfilePage() {
  const { t, user, signOut, showToast } = useStore();
  const [me, setMe] = useState<Me | null>(null);
  const [phone, setPhone] = useState("");
  const [lang, setLang] = useState("uz");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!apiEnabled || !user) return;
    api<Me>("/me").then((r) => { setMe(r); setPhone(r.user.phone ?? ""); setLang(r.user.lang === "ru" ? "ru" : "uz"); }).catch(() => setErr(t("catalog_error")));
  }, [user, t]);

  if (!apiEnabled) return <div className="container empty"><div className="notice">{t("api_off")}</div></div>;
  if (!user) return <div className="container empty"><p className="muted">{t("signin_to_order")}</p><SignIn big /></div>;

  const save = async () => {
    setBusy(true); setErr(null);
    try {
      await api("/me", { method: "PUT", body: { phone: phone.trim() || null, lang } });
      showToast(t("pf_saved"));
    } catch (e) { setErr(t(`err_${e instanceof ApiError ? e.code : "x"}` as Key)); } finally { setBusy(false); }
  };
  const roles = me ? [
    me.user.role === "admin" && (me.superAdmin ? t("pf_r_super") : t("pf_r_admin")),
    me.supplier && `${t("pf_r_owner")} · ${me.supplier.name}`,
    me.staffOf && `${t("pf_r_staff")} · ${me.staffOf.name}`,
    me.owner && t("pf_r_fridge"),
  ].filter(Boolean) as string[] : [];

  return (
    <div className="container profile">
      <div className="page-head"><h1>{t("pf_title")}</h1></div>
      <div className="pf-card">
        <div className="pf-who">
          {user.photo_url ? <img src={user.photo_url} alt="" width={56} height={56} /> : <div className="supplier-avatar big"><Icon name="star" size={26} /></div>}
          <div>
            <b>{[user.first_name, user.last_name].filter(Boolean).join(" ")}</b>
            {user.username && <span className="meta">@{user.username}</span>}
            <div className="pf-roles">{(roles.length ? roles : [t("pf_r_customer")]).map((r) => <span key={r} className="stock-note">{r}</span>)}</div>
          </div>
        </div>
        {me ? (
          <form className="pf-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <label>{t("phone")}<input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="+998 90 123 45 67" /></label>
            <span className="meta">{t("pf_phone_hint")}</span>
            <label>{t("pf_bot_lang")}
              <select value={lang} onChange={(e) => setLang(e.target.value)}><option value="uz">O'zbekcha</option><option value="ru">Русский</option></select>
            </label>
            {err && <div className="notice">{err}</div>}
            <button className="btn" disabled={busy}>{t("save")}</button>
          </form>
        ) : !err ? <p className="muted">{t("loading")}</p> : <div className="notice">{err}</div>}
      </div>
      <div className="pf-links">
        <Link href="/orders/" className="mp-point"><Icon name="ticket" size={18} /><span style={{ flex: 1 }}>{t("my_orders")}</span><Icon name="arrow" size={16} /></Link>
        {(me?.supplier || me?.staffOf) && <Link href="/partner/" className="mp-point"><Icon name="chef" size={18} /><span style={{ flex: 1 }}>{t("pa_title")}</span><Icon name="arrow" size={16} /></Link>}
        {me?.owner && <Link href="/owner/" className="mp-point"><Icon name="locker" size={18} /><span style={{ flex: 1 }}>{t("ow_title")}</span><Icon name="arrow" size={16} /></Link>}
        {(me?.user.role === "admin" || (me?.roles ?? []).some((r) => r.role === "locker_operator")) && <Link href="/operator/" className="mp-point"><Icon name="locker" size={18} /><span style={{ flex: 1 }}>{t("op_title")}</span><Icon name="arrow" size={16} /></Link>}
        {me?.user.role === "admin" && <Link href="/admin/" className="mp-point"><Icon name="shield" size={18} /><span style={{ flex: 1 }}>{t("adm_title")}</span><Icon name="arrow" size={16} /></Link>}
      </div>
      <button className="btn ghost" onClick={signOut}>{t("tg_signout")}</button>
    </div>
  );
}
