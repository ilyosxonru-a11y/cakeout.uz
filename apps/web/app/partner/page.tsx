"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatPrice, LANGS, pointById, type Lang } from "@/lib/data";
import { fmtDay } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { api, apiEnabled, ApiError, type ApiSupplier } from "@/lib/api";
import { BrandMark } from "@/components/Header";
import { Icon, type IconName } from "@/components/Icon";
import { SignIn, TelegramLogo, TgLink } from "@/components/Telegram";
import { PayoutForm } from "@/components/PayoutForm";
import { ApplyForm, FridgeStock, IncomingOrders, MenuEditor, PayoutTab, savePayout } from "@/components/PartnerDashboard";
import { DocumentsSection, TeamSection } from "@/components/PartnerTeam";
import type { Key } from "@/lib/i18n";

type Tab = "home" | "orders" | "menu" | "book" | "account" | "help";
const TABS: { id: Tab; icon: IconName; label: Key }[] = [
  { id: "home", icon: "star", label: "pa_tab_home" },
  { id: "orders", icon: "ticket", label: "pd_orders" },
  { id: "menu", icon: "chef", label: "pd_menu" },
  { id: "book", icon: "locker", label: "pa_tab_book" },
  { id: "account", icon: "shield", label: "pa_tab_account" },
  { id: "help", icon: "send", label: "pa_tab_help" },
];

/**
 * Partner (supplier) app — opened from @CakeOutUzBot (/partner or the partner menu button) as a
 * Telegram Mini App, or at cakeout.uz/partner/ in a browser. Signed-in partners only.
 */
export default function PartnerApp() {
  const { t, user, lang, setLang } = useStore();
  const [tab, setTabState] = useState<Tab>("home");
  const [supplier, setSupplier] = useState<ApiSupplier | null | undefined>(undefined);
  // Staff of a supplier: same app, orders and fridge only (no money, products or settings).
  const [staffOf, setStaffOf] = useState<{ id: string; name: string; regions: string[]; status: string } | null>(null);
  const [joinErr, setJoinErr] = useState<string | null>(null);

  // The partner app has its own chrome: hide the customer site's header, footer and tab bar.
  useEffect(() => {
    document.body.classList.add("partner-mode");
    const h = window.location.hash.slice(1) as Tab;
    if (TABS.some((x) => x.id === h)) setTabState(h);
    return () => document.body.classList.remove("partner-mode");
  }, []);
  const setTab = (x: Tab) => {
    setTabState(x);
    history.replaceState(null, "", `#${x}`);
    window.scrollTo({ top: 0 });
  };

  const refresh = useCallback(() => {
    api<{ supplier: ApiSupplier | null; staffOf: { id: string; name: string; regions: string[]; status: string } | null }>("/me")
      .then((r) => { setSupplier(r.supplier); setStaffOf(r.staffOf ?? null); if (!r.supplier && r.staffOf) setTabState((x) => (x === "orders" || x === "book" || x === "help" ? x : "orders")); })
      .catch(() => setSupplier(null));
  }, []);
  // Invite link opened in a browser: cakeout.uz/partner/?staff=<code> → join that supplier's team after signing in.
  useEffect(() => {
    if (!apiEnabled || !user) return;
    const code = new URLSearchParams(window.location.search).get("staff");
    const go = code
      ? api("/staff/claim", { body: { code } }).then(() => history.replaceState(null, "", "/partner/#orders")).catch((e) => setJoinErr(e instanceof ApiError ? e.code : "x"))
      : Promise.resolve();
    go.finally(refresh);
  }, [user, refresh]);

  const ready = supplier && supplier.status === "approved" && supplier.payout_ready;

  return (
    <div className="pa">
      <header className="pa-top">
        <Link href="/partner/" className="brand" onClick={() => setTab("home")}>
          <BrandMark size={32} />
          <span className="pa-brand"><b>CakeOut</b><span>{t("pa_title")}</span></span>
        </Link>
        <div className="pa-top-right">
          <label className="lang" title="Language">
            <Icon name="globe" size={15} />
            <select value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label="Language">
              {LANGS.map((x) => <option key={x.id} value={x.id}>{x.label} · {x.name}</option>)}
            </select>
            <span aria-hidden>{LANGS.find((x) => x.id === lang)?.label}</span>
          </label>
          {/* Help is always one tap away */}
          <button className="icon-btn pa-help-btn" onClick={() => setTab("help")} aria-label={t("pa_tab_help")} title={t("pa_tab_help")}>?</button>
        </div>
      </header>

      <main className="pa-main">
        {!apiEnabled ? (
          <div className="notice">{t("api_off")}</div>
        ) : tab === "help" ? (
          <Help />
        ) : !user ? (
          <Login />
        ) : supplier === undefined ? (
          <p className="muted">{t("loading")}</p>
        ) : !supplier && staffOf ? (
          <>
            <div className="pa-staff-bar"><Icon name="chef" size={16} /> {t("tm_staff_of", { s: staffOf.name })}</div>
            {tab === "book" ? <FridgeStock supplier={{ ...staffOf, payout: null, payout_ready: true } as unknown as ApiSupplier} staff /> : <IncomingOrders />}
          </>
        ) : !supplier ? (
          <ApplyForm onDone={refresh} />
        ) : supplier.status !== "approved" ? (
          <div className="pd-gate"><Icon name="clock" size={26} /><div><h2>{supplier.name}</h2><p>{supplier.status === "pending" ? t("pd_pending") : t("pd_rejected")}</p></div></div>
        ) : !supplier.payout_ready ? (
          <div className="pd">
            <div className="pd-gate"><Icon name="shield" size={26} /><div><h2>{t("po_need_t")}</h2><p className="muted">{t("po_need_d")}</p></div></div>
            <PayoutForm onSubmit={savePayout(refresh)} />
          </div>
        ) : tab === "home" ? (
          <Overview name={user.first_name} supplier={supplier} go={setTab} />
        ) : tab === "orders" ? (
          <IncomingOrders />
        ) : tab === "menu" ? (
          <MenuEditor />
        ) : tab === "book" ? (
          <><FridgeStock supplier={supplier} /><Bookings /></>
        ) : (
          <><PayoutTab supplier={supplier} onChange={refresh} /><TeamSection /><DocumentsSection /></>
        )}
        {joinErr && <div className="notice">{t(`err_${joinErr}` as Key)}</div>}
      </main>

      {user && apiEnabled && (
        <nav className="pa-tabs" aria-label={t("pa_title")}>
          {TABS.filter((x) => (!supplier && staffOf ? ["orders", "book", "help"].includes(x.id) : ready || x.id === "help" || x.id === "home")).map((x) => (
            <button key={x.id} className={tab === x.id ? "on" : ""} onClick={() => setTab(x.id)}>
              <Icon name={x.icon} size={21} />
              <span>{t(x.label)}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

function Login() {
  const { t } = useStore();
  return (
    <div className="pa-login">
      <TelegramLogo size={64} />
      <h1>{t("pa_login_t")}</h1>
      <p className="muted">{t("pa_login_d")}</p>
      <SignIn big />
      <div className="pa-login-links">
        <Link href="/" className="link">{t("pa_to_site")} <Icon name="arrow" size={15} /></Link>
      </div>
    </div>
  );
}

type Overview = {
  orders: { new: number; accepted: number; ready: number };
  products: { active: number; total: number; lowStock: number };
  bookings: { upcoming: number; cells: number; nextDay: string | null };
  money: { pending: number; paidOut: number };
};

function Overview({ name, supplier, go }: { name: string; supplier: ApiSupplier; go: (t: Tab) => void }) {
  const { t, lang } = useStore();
  const [o, setO] = useState<Overview | null>(null);
  useEffect(() => {
    const load = () => api<Overview>("/provider/overview").then(setO).catch(() => {});
    load();
    const timer = setInterval(load, 20000);
    return () => clearInterval(timer);
  }, []);
  const day = (d: string) => fmtDay(d, lang);

  return (
    <div className="pa-home">
      <div>
        <h1 className="pa-h1">{t("ov_hello", { name })}</h1>
        <p className="muted">{supplier.name}</p>
      </div>
      {!o ? <p className="muted">{t("loading")}</p> : (
        <>
          <div className="ov-grid">
            <button className={`ov-card ${o.orders.new ? "hot" : ""}`} onClick={() => go("orders")}>
              <span>{t("ov_new_orders")}</span><b>{o.orders.new}</b>
            </button>
            <button className="ov-card" onClick={() => go("orders")}><span>{t("ov_in_progress")}</span><b>{o.orders.accepted}</b></button>
            <button className="ov-card" onClick={() => go("orders")}><span>{t("ov_ready")}</span><b>{o.orders.ready}</b></button>
            <button className="ov-card" onClick={() => go("account")}><span>{t("earn_pending")}</span><b className="sm">{formatPrice(o.money.pending, lang)}</b></button>
          </div>
          <div className="ov-rows">
            <button className="mp-point" onClick={() => go("book")}>
              <span className="point-ico locker"><Icon name="locker" size={18} /></span>
              <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                <b>{t("ov_bookings")}</b>
                <span className="meta">{t("ov_bookings_v", { n: o.bookings.upcoming, c: o.bookings.cells })}{o.bookings.nextDay ? ` · ${t("ov_next", { d: day(o.bookings.nextDay) })}` : ""}</span>
              </span>
              <Icon name="arrow" size={16} />
            </button>
            <button className="mp-point" onClick={() => go("menu")}>
              <span className="point-ico kiosk"><Icon name="chef" size={18} /></span>
              <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                <b>{t("ov_products")}: {o.products.active} / {o.products.total}</b>
                {o.products.lowStock > 0 && <span className="meta" style={{ color: "#8a5a14" }}>{t("ov_low", { n: o.products.lowStock })}</span>}
              </span>
              <Icon name="arrow" size={16} />
            </button>
          </div>
          <div>
            <div className="mp-sub" style={{ marginBottom: 8 }}>{t("ov_quick")}</div>
            <div className="ov-actions">
              <button className="btn small" onClick={() => go("book")}><Icon name="locker" size={16} /> {t("bk_book")}</button>
              <button className="btn ghost small" onClick={() => go("menu")}><Icon name="plus" size={16} /> {t("pd_add")}</button>
              <button className="btn ghost small" onClick={() => go("help")}>? {t("pa_tab_help")}</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

type Avail = { days: string[]; points: { pointId: string; cells: number; days: { day: string; free: number; mine: number }[] }[] };
type Booking = { id: number; point_id: string; day: string; cells: number; note: string; status: string };

function Bookings() {
  const { t, l, lang, showToast } = useStore();
  const [av, setAv] = useState<Avail | null>(null);
  const [mine, setMine] = useState<Booking[]>([]);
  const [pointId, setPointId] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [cells, setCells] = useState(1);
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([api<Avail>("/provider/availability?days=14"), api<Booking[]>("/provider/bookings")]);
    setAv(a);
    setMine(b);
    setPointId((p) => p ?? a.points[0]?.pointId ?? null);
  }, []);
  useEffect(() => { load().catch(() => setAv({ days: [], points: [] })); }, [load]);

  const fmt = (d: string, opts: Partial<Record<"weekday" | "day" | "month", string>>) => fmtDay(d, lang, Object.keys(opts) as ("weekday" | "day" | "month")[]);
  if (!av) return <p className="muted">{t("loading")}</p>;
  if (!av.points.length) return <div className="notice">{t("bk_no_regions")}</div>;

  const p = av.points.find((x) => x.pointId === pointId) ?? av.points[0];
  const slot = day ? p.days.find((d) => d.day === day) : undefined;
  const maxCells = Math.max(1, Math.min(slot?.free ?? 1, 50));
  const today = new Date().toISOString().slice(0, 10);

  const book = async () => {
    if (!day) return;
    setErr(null);
    setBusy(true);
    try {
      await api("/provider/bookings", { body: { pointId: p.pointId, day, cells, note } });
      showToast(t("bk_booked"));
      setNote("");
      setCells(1);
      await load();
    } catch (e) {
      setErr(e instanceof ApiError ? e.code : String(e));
      await load();
    } finally {
      setBusy(false);
    }
  };
  const cancel = async (id: number) => {
    try {
      await api(`/provider/bookings/${id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      showToast(t(`bk_err_${e instanceof ApiError ? e.code : "x"}` as Key) || String(e));
    }
  };

  return (
    <div className="bk">
      <div>
        <h1 className="pa-h1">{t("bk_title")}</h1>
        <p className="muted">{t("bk_desc")}</p>
      </div>

      <div className="mp-sub">{t("pickup_point")}</div>
      <div className="bk-points">
        {av.points.map((x) => {
          const pt = pointById(x.pointId);
          return (
            <button key={x.pointId} className={`bk-point ${x.pointId === p.pointId ? "on" : ""}`} onClick={() => { setPointId(x.pointId); setDay(null); setErr(null); }}>
              <span className={`point-ico ${pt?.kind ?? "locker"}`}><Icon name={pt?.kind === "kiosk" ? "store" : "locker"} size={18} /></span>
              <span><b>{pt ? l(pt.name) : x.pointId}</b><span className="meta">{x.cells} · {pt?.hours}</span></span>
            </button>
          );
        })}
      </div>

      <div className="mp-sub">{t("bk_day")}</div>
      <div className="bk-days">
        {p.days.map((d) => {
          const full = d.free <= 0;
          return (
            <button key={d.day} disabled={full} className={`bk-day ${day === d.day ? "on" : ""} ${full ? "full" : d.free <= 5 ? "low" : ""}`}
              onClick={() => { setDay(d.day); setCells(1); setErr(null); }}>
              <span className="wd">{fmt(d.day, { weekday: "short" })}</span>
              <b>{fmt(d.day, { day: "numeric" })}</b>
              <span className="mo">{fmt(d.day, { month: "short" })}</span>
              <span className="fr">{full ? t("bk_full") : t("bk_free", { n: d.free })}</span>
              {d.mine > 0 && <span className="mine">{t("bk_your", { n: d.mine })}</span>}
            </button>
          );
        })}
      </div>

      {day && slot && (
        <form className="pd-form bk-form" onSubmit={(e) => { e.preventDefault(); book(); }}>
          <div className="meta">{t("bk_cells_left", { n: slot.free })}</div>
          <label>{t("bk_cells")}</label>
          <div className="qty bk-qty">
            <button type="button" onClick={() => setCells(Math.max(1, cells - 1))} aria-label="−"><Icon name="minus" size={16} /></button>
            <span>{cells}</span>
            <button type="button" onClick={() => setCells(Math.min(maxCells, cells + 1))} aria-label="+"><Icon name="plus" size={16} /></button>
          </div>
          <label>{t("bk_note")}<input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></label>
          {err && <div className="notice">{t(`bk_err_${err}` as Key) || err}</div>}
          <button className="btn" disabled={busy || slot.free < cells}><Icon name="locker" size={18} /> {t("bk_book")} · {fmt(day, { day: "numeric", month: "short" })}</button>
        </form>
      )}

      <div className="mp-sub" style={{ marginTop: 8 }}>{t("bk_mine")}</div>
      {mine.length === 0 ? <p className="muted">{t("bk_none")}</p> : (
        <div className="pd-list" style={{ maxWidth: "none" }}>
          {mine.map((b) => {
            const pt = pointById(b.point_id);
            const off = b.status !== "booked";
            return (
              <div key={b.id} className={`mp-item ${off ? "dim" : ""}`} style={{ padding: 12 }}>
                <div className="bk-date"><b>{fmt(b.day, { day: "numeric" })}</b><span>{fmt(b.day, { month: "short" })}</span></div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b>{pt ? l(pt.name) : b.point_id}</b>
                  <span className="meta">{b.cells} × {t("ticket_cell").toLowerCase()}{b.note ? ` · ${b.note}` : ""}{off ? ` · ${t("bk_cancelled")}` : ""}</span>
                </div>
                {!off && b.day > today && <button className="btn ghost small" onClick={() => cancel(b.id)}>{t("cancel")}</button>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Help() {
  const { t } = useStore();
  return (
    <div className="help">
      <h1 className="pa-h1">{t("help_title")}</h1>
      <div className="faq">
        {([1, 2, 3, 4, 5, 6] as const).map((n) => (
          <details key={n} open={n === 1}>
            <summary>{t(`faq${n}_q`)}</summary>
            <p>{t(`faq${n}_a`)}</p>
          </details>
        ))}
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
