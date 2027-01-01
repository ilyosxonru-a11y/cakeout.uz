"use client";

// What every customer screen shares: the design config, texts, navigation (with the phone's back button), favourites, orders.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, apiEnabled, type ApiOrder } from "@/lib/api";
import { formatPrice, points, productById, productHref, supplierById, type Product } from "@/lib/data";
import { fmtWeight, needsStock, unitOf, unitsLeft, variantsOf, type Variant } from "@/lib/sale";
import { useStore } from "@/lib/store";
import { inMiniApp, openTelegram } from "@/lib/telegram";
import { useRouter } from "next/navigation";
import { FEATURES, merge, TYPES, type Config, type FeatureId, type Saved } from "./config";
import { TEXTS, type TextKey } from "./texts";

export type Screen = "home" | "catalog" | "map" | "cart" | "orders" | "profile" | "product" | "pickup";
export type Sheet = "fridge" | "signin" | "pay";
export type Nav = { s: Screen; id?: string; v?: string; cat?: string; sheet?: Sheet };
export type Order = ApiOrder & { pickup_date?: string | null; rating?: number | null };
export const LIVE = ["awaiting_payment", "paid", "preparing", "ready"];

type App = {
  cfg: Config; on: (f: FeatureId) => boolean; testLogin: boolean;
  tx: (k: TextKey, vars?: Record<string, string | number>) => string;
  nav: Nav; go: (n: Nav) => void; back: () => void; sheet: (s: Sheet, id?: string) => void;
  /** On the website rather than in Telegram or the Android app. */
  site: boolean;
  fridgeId: string;
  favs: string[]; toggleFav: (id: string) => void;
  orders: Order[] | null; ordersError: boolean; loadOrders: () => Promise<Order[] | null>;
};
const Ctx = createContext<App | null>(null);
export const useApp = () => { const a = useContext(Ctx); if (!a) throw new Error("useApp outside AppProvider"); return a; };

const SCREENS: Screen[] = ["home", "catalog", "map", "cart", "orders", "profile", "product", "pickup"];
const readNav = (): Nav => {
  const q = new URLSearchParams(window.location.search), s = q.get("s") as Screen;
  const get = (k: string) => q.get(k) ?? undefined;
  return { s: SCREENS.includes(s) ? s : "home", id: get("id"), v: get("v"), cat: get("cat"), sheet: get("sheet") as Sheet | undefined };
};
// Telegram's sign-in data sits in the address after "#", so it must survive every screen change.
const urlOf = (n: Nav) => {
  const q = new URLSearchParams(Object.entries(n).filter(([k, v]) => v && !(k === "s" && v === "home")) as [string, string][]).toString();
  return `${window.location.pathname}${q ? `?${q}` : ""}${window.location.hash}`;
};
export const isWide = () => window.matchMedia("(min-width: 641px)").matches;
/** On a computer the website keeps its own wide pages for everything past the home page. */
const sitePage = (n: Nav) => (n.s === "product" && n.id ? productHref(n.id) : n.s === "map" ? "/points/" : n.s === "catalog" ? `/catalog/${TYPES.find((t) => t.id === n.cat)?.cat ? `?cat=${n.cat}` : ""}` : n.s === "pickup" ? "/orders/" : `/${n.s}/`);
export const openLink = (url: string) => { if (inAndroidApp()) window.location.href = url; else openTelegram(url); };
/** Inside our Android app (its web view adds this name). */
export const inAndroidApp = () => typeof navigator !== "undefined" && /CakeOutApp\//.test(navigator.userAgent);

const CACHE = "co.app"; // last design seen, so the app opens in the right colours before the network answers
const readJson = <T,>(key: string, none: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? "") as T; } catch { return none; } };

export function AppProvider({ website, children }: { website: boolean; children: ReactNode }) {
  const { l, user, pointId, catalogStatus, catalogVersion, stock } = useStore();
  const [saved, setSaved] = useState<Saved | null>(null);
  const [testLogin, setTestLogin] = useState(false);
  const [nav, setNav] = useState<Nav>({ s: "home" });
  const [site, setSite] = useState(website);
  const [favs, setFavs] = useState<string[]>([]);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [ordersError, setOrdersError] = useState(false);
  const depth = useRef(0);
  const router = useRouter();

  useEffect(() => {
    setNav(readNav());
    setSaved(readJson<Saved | null>(CACHE, null));
    setFavs(readJson<string[]>("co.favs", []));
    setSite(website && !inMiniApp() && !inAndroidApp());
    if (new URLSearchParams(window.location.search).has("preview")) { // Admin → App design shows unsaved changes here
      const on = (e: MessageEvent) => { if (e.origin === window.location.origin && e.data?.type === "co-design") setSaved(e.data.config as Saved); };
      window.addEventListener("message", on);
      window.parent.postMessage({ type: "co-design-ready" }, window.location.origin);
      return () => window.removeEventListener("message", on);
    }
    if (apiEnabled)
      api<{ config: Saved; testLogin: boolean }>("/app/config").then((r) => {
        setSaved(r.config); setTestLogin(r.testLogin);
        localStorage.setItem(CACHE, JSON.stringify(r.config));
      }).catch(() => {}); // keep the last design
  }, [website]);

  const cfg = useMemo(() => merge(saved), [saved]);

  // ── Navigation ──
  useEffect(() => {
    const pop = (e: PopStateEvent) => {
      depth.current = e.state?.depth ?? 0;
      setNav(readNav());
      requestAnimationFrame(() => window.scrollTo(0, e.state?.y ?? 0));
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  const go = useCallback((n: Nav) => {
    if (site && n.s !== "home" && !n.sheet && isWide()) return router.push(sitePage(n));
    window.history.replaceState({ ...window.history.state, y: window.scrollY }, "");
    depth.current += 1;
    window.history.pushState({ depth: depth.current }, "", urlOf(n));
    setNav(n);
    if (!n.sheet) window.scrollTo(0, 0);
  }, [site, router]);
  const back = useCallback(() => {
    if (depth.current > 0) window.history.back();
    else { // opened straight on this screen (a link from the bot): there is nothing to go back to
      const n = { s: "home" as const };
      window.history.replaceState({ depth: 0 }, "", urlOf(n));
      setNav(n);
    }
  }, []);
  const sheet = (s: Sheet, id?: string) => go({ ...nav, id: id ?? nav.id, sheet: s });

  // ── Orders: refreshed while something is on its way ──
  const signedIn = !!user;
  const loadOrders = useCallback(async () => {
    try { const o = await api<Order[]>("/orders"); setOrders(o); setOrdersError(false); return o; } catch { setOrdersError(true); return null; }
  }, []);
  useEffect(() => { if (apiEnabled && signedIn) loadOrders(); else setOrders(null); }, [signedIn, loadOrders]);
  const waiting = !!orders?.some((o) => LIVE.includes(o.status));
  const fast = nav.s === "pickup" || nav.sheet === "pay" || testLogin; // test orders move on within seconds
  useEffect(() => {
    if (!signedIn || !waiting) return;
    const tick = () => { if (!document.hidden) loadOrders(); };
    const id = setInterval(tick, fast ? 4000 : 20000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, [signedIn, waiting, fast, loadOrders]);

  // Until the customer chooses, show the fridge with the most inside.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the catalog arrays change in place; catalogVersion marks it
  const fridgeId = useMemo(() => {
    if (pointId && points.some((p) => p.id === pointId)) return pointId;
    const full = (id: string) => Object.values(stock[id] ?? {}).filter((n) => n > 0).length;
    return [...points].sort((a, b) => full(b.id) - full(a.id))[0]?.id ?? "";
  }, [pointId, stock, catalogStatus, catalogVersion]);

  const value: App = {
    cfg, testLogin, nav, go, back, sheet, site, fridgeId, favs, orders, ordersError, loadOrders,
    on: (f) => cfg.features[f] ?? FEATURES.find((x) => x.id === f)!.on,
    tx: (k, vars) => Object.entries(vars ?? {}).reduce((s, [a, b]) => s.replace(`{${a}}`, String(b)), l(cfg.texts[k]?.uz ? cfg.texts[k]! : TEXTS[k])),
    toggleFav: (id) => {
      const next = favs.includes(id) ? favs.filter((x) => x !== id) : [...favs, id];
      setFavs(next);
      localStorage.setItem("co.favs", JSON.stringify(next));
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// ── Products as the screens show them ──
const tashkentHour = () => new Date(Date.now() + 5 * 3600_000).getUTCHours();
/** Same rule as the server (apps/api/src/pickup.ts): tomorrow, or the day after once the baker's cut-off hour has passed. */
export const bakeDays = (cutoffs: number[]) => (cutoffs.some((h) => tashkentHour() >= h) ? 2 : 1);
export const dayIn = (n: number) => new Date(Date.now() + 5 * 3600_000 + n * 86400_000).toISOString().slice(0, 10);

export function useProducts() {
  const { l, lang, stock } = useStore();
  const { tx, fridgeId } = useApp();
  const region = points.find((p) => p.id === fridgeId)?.region;
  const soldHere = (p: Product) => !!supplierById(p.supplier)?.regions.includes(region ?? "");
  const left = (p: Product, v: Variant) => unitsLeft(stock, fridgeId, p, v);
  const canBuy = (p: Product, v: Variant) => soldHere(p) && left(p, v) > 0;
  const price = (p: Product, v: Variant) => formatPrice(unitOf(p, v)!.price, lang);
  const baked = (p: Product) => bakeDays([supplierById(p.supplier)?.cutoffHour ?? 24]);
  const info = (p: Product) => {
    const readyV = (["portion", "whole", "kg"] as Variant[]).find((v) => unitOf(p, v) && needsStock(p, v) && canBuy(p, v));
    const bakeV: Variant | undefined = p.preorder && unitOf(p, "whole") && soldHere(p) ? "whole" : undefined;
    const v = readyV ?? bakeV ?? variantsOf(p)[0];
    return {
      v, ready: !!readyV, bake: !!bakeV, gone: !readyV && !bakeV, name: l(p.name).replace(/ \((.+)\)$/, ""), baker: supplierById(p.supplier)?.name ?? "",
      price: v ? `${price(p, v)}${v === "kg" ? ` / 100 ${fmtWeight(1, lang).replace(/^1 /, "")}` : ""}` : "",
      when: readyV ? tx("ready") : bakeV ? tx(baked(p) === 1 ? "tomorrow" : "dayAfter") : tx("gone"),
    };
  };
  return { info, left, canBuy, price, baked, soldHere, find: productById };
}
