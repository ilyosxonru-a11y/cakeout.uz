"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatPrice, LANGS, type L10n, type Lang } from "@/lib/data";
import { fmtDay, fmtMonth } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { api, apiEnabled, ApiError } from "@/lib/api";
import { BrandMark } from "@/components/Header";
import { Icon, type IconName } from "@/components/Icon";
import { SignIn, TelegramLogo, TgLink } from "@/components/Telegram";
import { PayoutForm, PayoutSummary, type MaskedPayout, type PayoutMethod } from "@/components/PayoutForm";
import { MonthlyTable } from "@/components/MonthlyTable";
import type { Key } from "@/lib/i18n";

type Month = { month: string; sales: number; orders: number; percent: number; rent: number; income: number; paidOut: number };
type Summary = {
  points: { id: string; name: L10n; kind: string; cells: number; ownerName: string; contract: { type: "percent" | "rent"; feeBp: number | null; rentMonthly: number | null; start: string | null }; payout: MaskedPayout; bookings: { day: string; cells: number }[] }[];
  balance: { pending: number; paidOut: number };
  thisMonth: Month;
  monthly: Month[];
  payoutReady: boolean;
};

type Tab = "home" | "income" | "points" | "account" | "help";
const TABS: { id: Tab; icon: IconName; label: Key }[] = [
  { id: "home", icon: "star", label: "pa_tab_home" },
  { id: "income", icon: "ticket", label: "ow_tab_income" },
  { id: "points", icon: "locker", label: "ow_tab_points" },
  { id: "account", icon: "shield", label: "pa_tab_account" },
  { id: "help", icon: "send", label: "pa_tab_help" },
];

/**
 * Refrigerator owner app — Telegram Mini App (from an invite link or /owner in @CakeOutUzBot)
 * and cakeout.uz/owner/ in a browser. Shows balance, monthly income, contract and bookings.
 */
export default function OwnerApp() {
  const { t, user, lang, setLang } = useStore();
  const [tab, setTabState] = useState<Tab>("home");
  const [s, setS] = useState<Summary | null | undefined>(undefined);
  const [inviteErr, setInviteErr] = useState(false);

  useEffect(() => {
    document.body.classList.add("partner-mode");
    const h = window.location.hash.slice(1) as Tab;
    if (TABS.some((x) => x.id === h)) setTabState(h);
    return () => document.body.classList.remove("partner-mode");
  }, []);
  const setTab = (x: Tab) => { setTabState(x); history.replaceState(null, "", `${window.location.pathname}#${x}`); window.scrollTo({ top: 0 }); };

  const load = useCallback(async () => {
    // A website invite (/owner/?invite=CODE) is claimed once the owner is signed in.
    const code = new URLSearchParams(window.location.search).get("invite");
    if (code) {
      try { await api("/owner/claim", { body: { code } }); } catch { setInviteErr(true); }
      history.replaceState(null, "", window.location.pathname);
    }
    try { setS(await api<Summary>("/owner/summary")); }
    catch (e) { setS(e instanceof ApiError && e.status === 403 ? null : null); }
  }, []);
  useEffect(() => { if (apiEnabled && user) load(); }, [user, load]);

  return (
    <div className="pa">
      <header className="pa-top">
        <Link href="/owner/" className="brand" onClick={() => setTab("home")}>
          <BrandMark size={32} />
          <span className="pa-brand"><b>CakeOut</b><span style={{ color: "var(--pist)" }}>{t("ow_title")}</span></span>
        </Link>
        <div className="pa-top-right">
          <label className="lang" title="Language">
            <Icon name="globe" size={15} />
            <select value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label="Language">
              {LANGS.map((x) => <option key={x.id} value={x.id}>{x.label} · {x.name}</option>)}
            </select>
            <span aria-hidden>{LANGS.find((x) => x.id === lang)?.label}</span>
          </label>
          <button className="icon-btn pa-help-btn" onClick={() => setTab("help")} aria-label={t("pa_tab_help")}>?</button>
        </div>
      </header>

      <main className="pa-main">
        {!apiEnabled ? <div className="notice">{t("api_off")}</div>
          : tab === "help" ? <OwnerHelp />
          : !user ? <OwnerLogin />
          : s === undefined ? <p className="muted">{t("loading")}</p>
          : s === null ? <div className="pd-gate"><Icon name="locker" size={26} /><div><h2>{t("ow_title")}</h2><p>{inviteErr ? t("ow_bad_invite") + " " : ""}{t("ow_not_owner")}</p></div></div>
          : tab === "home" ? <Home s={s} go={setTab} />
          : tab === "income" ? <Income s={s} />
          : tab === "points" ? <Points s={s} />
          : <Account s={s} onChange={load} />}
      </main>

      {user && apiEnabled && (
        <nav className="pa-tabs">
          {TABS.filter((x) => s || x.id === "help" || x.id === "home").map((x) => (
            <button key={x.id} className={tab === x.id ? "on" : ""} onClick={() => setTab(x.id)}>
              <Icon name={x.icon} size={21} /><span>{t(x.label)}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

function OwnerLogin() {
  const { t } = useStore();
  return (
    <div className="pa-login">
      <TelegramLogo size={64} />
      <h1>{t("ow_login_t")}</h1>
      <p className="muted">{t("ow_login_d")}</p>
      <SignIn big />
      <Link href="/" className="link" style={{ marginTop: 10 }}>{t("pa_to_site")} <Icon name="arrow" size={15} /></Link>
    </div>
  );
}

function ContractLine({ c }: { c: Summary["points"][number]["contract"] }) {
  const { t, lang } = useStore();
  const pct = (bp: number) => (bp / 100).toLocaleString("ru-RU", { maximumFractionDigits: 2 });
  return (
    <span className="meta">
      {c.type === "rent" ? t("ow_contract_rent", { a: formatPrice(c.rentMonthly ?? 0, lang) }) : t("ow_contract_percent", { p: pct(c.feeBp ?? 0) })}
      {c.start ? ` · ${t("ow_since", { d: fmtDay(c.start, lang, ["day", "month"]) })}` : ""}
    </span>
  );
}

function Home({ s, go }: { s: Summary; go: (t: Tab) => void }) {
  const { t, l, lang, user } = useStore();
  return (
    <div className="pa-home">
      <div>
        <h1 className="pa-h1">{t("ov_hello", { name: user?.first_name ?? "" })}</h1>
        <p className="muted">{s.points[0]?.ownerName}</p>
      </div>
      {!s.payoutReady && (
        <button className="pd-gate" style={{ textAlign: "left", width: "100%" }} onClick={() => go("account")}>
          <Icon name="shield" size={24} /><div><b>{t("ow_payout_need")}</b></div>
        </button>
      )}
      <div className="ov-grid">
        <button className="ov-card hot" onClick={() => go("income")}><span>{t("ow_balance")}</span><b className="sm">{formatPrice(s.balance.pending, lang)}</b></button>
        <button className="ov-card" onClick={() => go("income")}><span>{t("ow_this_month")}</span><b className="sm">{formatPrice(s.thisMonth.income, lang)}</b></button>
        <button className="ov-card" onClick={() => go("income")}><span>{t("ow_paid")}</span><b className="sm">{formatPrice(s.balance.paidOut, lang)}</b></button>
        <button className="ov-card" onClick={() => go("income")}><span>{t("ow_sales")} · {fmtMonth(s.thisMonth.month, lang)}</span><b className="sm">{formatPrice(s.thisMonth.sales, lang)}</b></button>
      </div>
      <div className="ov-rows">
        {s.points.map((p) => (
          <button key={p.id} className="mp-point" onClick={() => go("points")}>
            <span className={`point-ico ${p.kind}`}><Icon name={p.kind === "kiosk" ? "store" : "locker"} size={18} /></span>
            <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}><b>{l(p.name)}</b><ContractLine c={p.contract} /></span>
            <Icon name="arrow" size={16} />
          </button>
        ))}
      </div>
    </div>
  );
}

function Income({ s }: { s: Summary }) {
  const { t, lang } = useStore();
  const hasPercent = s.points.some((p) => p.contract.type === "percent");
  const hasRent = s.points.some((p) => p.contract.type === "rent");
  return (
    <div className="help">
      <h1 className="pa-h1">{t("mo_title")}</h1>
      <div className="earn">
        <div className="earn-card"><span>{t("ow_balance")}</span><b>{formatPrice(s.balance.pending, lang)}</b></div>
        <div className="earn-card"><span>{t("ow_paid")}</span><b>{formatPrice(s.balance.paidOut, lang)}</b></div>
      </div>
      <MonthlyTable
        rows={s.monthly}
        empty={t("mo_empty")}
        columns={[
          { key: "sales", label: t("ow_sales"), muted: true },
          ...(hasPercent ? [{ key: "percent" as const, label: t("ow_share") }] : []),
          ...(hasRent ? [{ key: "rent" as const, label: t("ow_rent") }] : []),
          { key: "income", label: t("ow_income"), strong: true },
          { key: "paidOut", label: t("ow_paid") },
        ]}
      />
    </div>
  );
}

function Points({ s }: { s: Summary }) {
  const { t, l, lang } = useStore();
  return (
    <div className="help">
      <h1 className="pa-h1">{t("ow_tab_points")}</h1>
      {s.points.map((p) => (
        <div key={p.id} className="comp-block">
          <div className="mp-head">
            <div className={`point-ico ${p.kind}`}><Icon name={p.kind === "kiosk" ? "store" : "locker"} size={22} /></div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <span className={`mp-type ${p.kind}`}>{p.kind === "kiosk" ? t("kiosk") : t("locker")} · {p.cells} {t("ticket_cell").toLowerCase()}</span>
              <h2 style={{ margin: 0 }}>{l(p.name)}</h2>
              <ContractLine c={p.contract} />
            </div>
          </div>
          <div className="mp-sub" style={{ margin: "14px 0 8px" }}>{t("ow_occupancy")}</div>
          {p.bookings.length === 0 ? <p className="muted">{t("ow_no_bookings")}</p> : (
            <div className="occ">
              {p.bookings.map((b) => (
                <div key={b.day} className="occ-day">
                  <span className="meta">{fmtDay(b.day, lang)}</span>
                  <div className="occ-bar"><i style={{ width: `${Math.min(100, (b.cells / Math.max(1, p.cells)) * 100)}%` }} /></div>
                  <b>{t("ow_occ_v", { c: b.cells, t: p.cells })}</b>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function Account({ s, onChange }: { s: Summary; onChange: () => void }) {
  const { t } = useStore();
  const [editing, setEditing] = useState(!s.payoutReady);
  const save = async (method: PayoutMethod, details: Record<string, string>) => {
    try { await api("/owner/payout", { method: "PUT", body: { method, details } }); setEditing(false); onChange(); return null; }
    catch (e) { return e instanceof ApiError ? e.code : String(e); }
  };
  return (
    <div className="help">
      <h1 className="pa-h1">{t("po_tab")}</h1>
      {editing ? <PayoutForm onSubmit={save} /> : (
        <div className="mp-item" style={{ padding: 16 }}>
          <div style={{ flex: 1, minWidth: 0 }}><span className="meta">{t("po_connected")}</span><PayoutSummary p={s.points[0]?.payout ?? null} /></div>
          <button className="btn ghost small" onClick={() => setEditing(true)}>{t("po_change")}</button>
        </div>
      )}
    </div>
  );
}

function OwnerHelp() {
  const { t } = useStore();
  const items: [Key, Key][] = [["owf1_q", "owf1_a"], ["owf2_q", "owf2_a"], ["owf3_q", "owf3_a"], ["faq5_q", "faq5_a"]];
  return (
    <div className="help">
      <h1 className="pa-h1">{t("help_title")}</h1>
      <div className="faq">
        {items.map(([q, a], i) => <details key={q} open={i === 0}><summary>{t(q)}</summary><p>{t(a)}</p></details>)}
      </div>
      <div className="help-contact">
        <TelegramLogo size={40} />
        <p>{t("help_contact")}</p>
        <div className="ov-actions">
          <TgLink target="group" className="btn tg small"><TelegramLogo size={16} /> {t("help_group")}</TgLink>
          <TgLink target="bot" className="btn ghost small">{t("help_bot")}</TgLink>
        </div>
      </div>
    </div>
  );
}
