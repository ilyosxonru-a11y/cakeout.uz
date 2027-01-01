"use client";

// What every bakery screen shares: who is signed in, today's work, texts and navigation.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useUrlNav } from "@/kit/nav";
import { THEME, type Theme } from "@/kit/theme";
import { api, apiEnabled, ApiError, setToken, type ApiProduct, type ApiSupplier } from "@/lib/api";
import type { L10n } from "@/lib/data";
import { fmtDay } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { inMiniApp } from "@/lib/telegram";
import { TEXTS, type TextKey } from "./texts";
import { ordersOf, type Home, type Order, type Status } from "./work";

export type Screen = "today" | "orders" | "map" | "menu" | "money" | "profile" | "help" | "load" | "add";
export type Sheet = "order" | "reject" | "book" | "product" | "payout" | "invite" | "hour" | "low" | "docs";
export type Nav = { s: Screen; id?: string; tab?: string; sheet?: Sheet };
/** What the person may see: the screens, or a step that comes before them. */
export type Access = "off" | "loading" | "offline" | "signin" | "apply" | "pending" | "rejected" | "paused" | "payout" | "ok";
type Me = { supplier: ApiSupplier | null; staffOf: { id: string; name: string; status: string } | null };

type Baker = {
  access: Access; me: Me | null; owner: boolean; loadMe: () => Promise<void>; testSite: boolean; theme: Theme;
  /** False on a test site without its own bot yet: nobody would answer there. */
  telegram: boolean;
  home: Home | null; loadHome: () => Promise<void>;
  /** The menu: null until it is loaded, "failed" when it could not be. */
  products: ApiProduct[] | "failed" | null; loadProducts: () => Promise<void>;
  tx: (k: TextKey, vars?: Record<string, string | number>) => string; nameOf: (v: L10n | null | undefined) => string; placeOf: (pointId: string) => string;
  /** "Tomorrow by 10:00", and whether that time has passed. */
  due: (day: string) => { text: string; late: boolean };
  nav: Nav; go: (n: Nav) => void; back: () => void; replace: (n: Nav) => void; sheet: (s: Sheet, id?: string) => void;
  /** One server call at a time; says what went wrong, or `done` when it worked. */
  run: <R>(job: () => Promise<R>, done?: string) => Promise<R | undefined>; busy: boolean; why: (e: unknown) => string;
  answer: (o: Order, status: Extract<Status, "accepted" | "ready" | "rejected">) => Promise<void>;
  /** Codes read from fridge stickers, per fridge. Kept only while the app is open. */
  codes: Record<string, string>;
};
const Ctx = createContext<Baker | null>(null);
export const useBaker = () => { const b = useContext(Ctx); if (!b) throw new Error("useBaker outside BakerProvider"); return b; };

const SCREENS: Screen[] = ["today", "orders", "map", "menu", "money", "profile", "help", "load", "add"];
const START: Nav = { s: "today" };
const readNav = (q: URLSearchParams): Nav => {
  const s = q.get("s") as Screen, get = (k: string) => q.get(k) ?? undefined;
  return { s: SCREENS.includes(s) ? s : "today", id: get("id"), tab: get("tab"), sheet: get("sheet") as Sheet | undefined };
};
/** Addresses of the partner page before this app: they are in old bot messages and bookmarks. */
const OLD: Record<string, Nav> = { "#home": { s: "today" }, "#orders": { s: "orders" }, "#menu": { s: "menu" }, "#book": { s: "map" }, "#account": { s: "profile" }, "#help": { s: "help" } };
/** Staff work with orders and fridges only. */
const STAFF: Screen[] = ["today", "orders", "map", "load", "profile", "help"];
const savedTheme = () => { try { return (JSON.parse(localStorage.getItem("co.app") ?? "") as { theme?: Partial<Theme> }).theme; } catch { return undefined; } };
const tashkentHour = () => new Date(Date.now() + 5 * 3600_000).getUTCHours();

export function BakerProvider({ children }: { children: ReactNode }) {
  const { l, lang, user, setUser, showToast } = useStore();
  const [me, setMe] = useState<Me | null>(null);
  const [asked, setAsked] = useState<"no" | "yes" | "failed">("no");
  const [home, setHome] = useState<Home | null>(null);
  const [homeFailed, setHomeFailed] = useState(false);
  const [products, setProducts] = useState<Baker["products"]>(null);
  const [testSite, setTestSite] = useState(false);
  const [telegram, setTelegram] = useState(true);
  const [theme, setTheme] = useState<Theme>(THEME);
  const [waiting, setWaiting] = useState(true); // for the saved sign-in and the first answer; in Telegram for the sign-in, which happens by itself
  const [busy, setBusy] = useState(false);
  const turn = useRef(0), working = useRef(false), codes = useRef<Record<string, string>>({}), invite = useRef<string | null>(null), known = useRef<Set<string> | null>(null);
  const { nav, go, back, replace } = useUrlNav(START, readNav);
  const screen = useRef(nav.s);
  screen.current = nav.s;

  const tx = (k: TextKey, vars?: Record<string, string | number>) => Object.entries(vars ?? {}).reduce((s, [a, b]) => s.replaceAll(`{${a}}`, String(b)), l(TEXTS[k]));
  const why = (e: unknown) => (e instanceof ApiError ? tx(`e_${e.code}` in TEXTS ? (`e_${e.code}` as TextKey) : "error") : tx("offline"));
  const say = useRef({ tx, showToast });
  say.current = { tx, showToast };

  // Links that open the app: a fridge sticker, a staff invite, and the old page's addresses.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search), fridge = q.get("fridge"), old = OLD[window.location.hash];
    invite.current = q.get("staff");
    if (fridge) {
      if (q.get("code")) codes.current[fridge] = q.get("code")!;
      replace({ s: "load", id: fridge });
    } else if (old) {
      window.history.replaceState(null, "", window.location.pathname);
      replace(old);
    }
    setTheme({ ...THEME, ...savedTheme() });
    if (apiEnabled) api<{ config: { theme?: Partial<Theme> }; testLogin: boolean; telegram?: boolean }>("/app/config").then((r) => { setTheme({ ...THEME, ...r.config.theme }); setTestSite(r.testLogin); setTelegram(r.telegram !== false); }).catch(() => {}).finally(() => { if (!inMiniApp()) setWaiting(false); });
    const t = setTimeout(() => setWaiting(false), 7000);
    return () => clearTimeout(t);
  }, [replace]);

  // ── Who is this? ──
  const uid = user?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: setUser is a new function on every store update
  const loadMe = useCallback(async () => {
    try {
      if (invite.current) {
        const code = invite.current;
        invite.current = null;
        await api("/staff/claim", { body: { code } }).then(() => say.current.showToast(say.current.tx("joined")), (e) => say.current.showToast(say.current.tx(e instanceof ApiError ? "inviteBad" : "offline")));
        replace(START);
      }
      const mine = ++turn.current, r = await api<Me>("/me");
      if (mine !== turn.current) return; // a newer answer is on its way
      setMe(r);
      setAsked("yes");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { setToken(null); setUser(null); } else setAsked((a) => (a === "yes" ? a : "failed"));
    }
  }, [replace]);
  useEffect(() => {
    setMe(null); setAsked("no"); setHome(null); setProducts(null); known.current = null;
    if (apiEnabled && uid) loadMe();
  }, [uid, loadMe]);

  const s = me?.supplier, staff = me?.staffOf;
  const access: Access = !apiEnabled ? "off" : !user ? (waiting ? "loading" : "signin") : asked === "failed" ? "offline" : !me ? "loading"
    : s ? (s.status !== "approved" ? s.status : s.payout_ready ? "ok" : "payout") : staff ? (staff.status === "approved" ? "ok" : "paused") : "apply";

  // ── Today's work: asked for again every 20 seconds while the app is on screen ──
  const loadHome = useCallback(async () => {
    try {
      const h = await api<Home>("/provider/home");
      const fresh = ordersOf(h.open).filter((o) => o.status === "new").map((o) => o.id);
      if (known.current && screen.current !== "load" && fresh.some((id) => !known.current!.has(id))) { say.current.showToast(say.current.tx("cameIn")); navigator.vibrate?.(200); }
      known.current = new Set([...(known.current ?? []), ...fresh]);
      setHome(h); setHomeFailed(false);
    } catch (e) {
      setHomeFailed(true);
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) loadMe(); // no longer on the team
    }
  }, [loadMe]);
  const loadProducts = useCallback(() => api<ApiProduct[]>("/provider/products").then(setProducts, () => setProducts((p) => (Array.isArray(p) ? p : "failed"))), []);
  useEffect(() => {
    if (access !== "ok") return;
    const tick = () => { if (!document.hidden) loadHome(); };
    loadHome();
    const id = setInterval(tick, 20000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, [access, loadHome]);

  // Test site: the sample bakery's made-up customers order, collect and buy while someone is looking.
  const sample = !!home?.bakery.test;
  useEffect(() => {
    if (!sample) return;
    const play = async (): Promise<void> => {
      const { did } = await api<{ did: string | null }>("/provider/play", { method: "POST" });
      if (did === "ordering") return play(); // placed; the next call pays for it
      const text = { approved: "approved", collected: "tookIt", sold: "soldOne" }[did ?? ""] as TextKey | undefined;
      if (text && screen.current !== "load") say.current.showToast(say.current.tx(text));
      if (did === "approved") await loadProducts();
      if (did) await loadHome();
    };
    const turnOn = () => { if (!document.hidden) play().catch(() => {}); };
    turnOn(); // the first order comes at once
    const id = setInterval(turnOn, 10000);
    return () => clearInterval(id);
  }, [sample, loadHome, loadProducts]);

  const run = async <R,>(job: () => Promise<R>, done?: string): Promise<R | undefined> => {
    if (working.current) return;
    working.current = true; setBusy(true);
    try { const r = await job(); if (done) showToast(done); return r; }
    catch (e) { showToast(why(e)); }
    finally { working.current = false; setBusy(false); }
  };

  const owner = !!s, allowed = owner || STAFF.includes(nav.s);
  const value: Baker = {
    access: access === "ok" && !home ? (homeFailed ? "offline" : "loading") : access, me, owner, loadMe, testSite, telegram, theme, home, loadHome, products, loadProducts, tx, why, run, busy, codes: codes.current,
    nav: allowed ? nav : START, go, back, replace, sheet: (sh, id) => go({ ...nav, id: id ?? nav.id, sheet: sh }),
    nameOf: (v) => (v ? l({ ...v, uz: v.uz || v.ru || v.en || "" }) : ""),
    placeOf: (id) => { const f = home?.fridges.find((x) => x.id === id); return f ? l(f.name) : id; },
    due: (day) => {
      const today = home?.today ?? "", late = day < today || (day === today && tashkentHour() >= 10), d = fmtDay(day, lang, ["day", "month"]);
      return { late, text: late ? tx("late", { d: day === today ? tx("wasToday") : d }) : day === today ? tx("dueToday") : day === home?.tomorrow ? tx("dueTomorrow") : tx("dueDay", { d }) };
    },
    answer: async (o, status) => {
      if (working.current) return;
      setHome((h) => h && { ...h, open: status === "rejected" ? h.open.filter((x) => x.id !== o.id) : h.open.map((x) => (x.id === o.id ? { ...x, supplier_status: status } : x)) }); // at once; the server's answer follows
      await run(() => api(`/provider/orders/${o.id}`, { method: "PATCH", body: { status } }), status === "accepted" ? tx("accepted", { id: o.id }) : tx(status === "ready" ? "nowBring" : "declined"));
      await loadHome();
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Open orders by what has to be done with them. */
export function useOrders() {
  const { home } = useBaker();
  return useMemo(() => {
    const all = ordersOf(home?.open ?? []), by = (s: Status) => all.filter((o) => o.status === s);
    return { fresh: by("new"), baking: by("accepted"), ready: by("ready"), done: ordersOf(home?.done ?? []) };
  }, [home]);
}
