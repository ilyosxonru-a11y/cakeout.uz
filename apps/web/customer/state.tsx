"use client";

// What every customer screen shares: the design config, texts, navigation (with the phone's back button), favourites, orders.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useUrlNav } from "@/kit/nav";
import { inAndroidApp } from "@/kit/phone";
import { api, apiEnabled, type ApiOrder } from "@/lib/api";
import { bakeDays, dayIn, formatPrice, points, productById, productHref, supplierById, type Product } from "@/lib/data";
import { fmtDay } from "@/lib/dates";
import { choicesOf, fmtWeight, readyIn, stepOf, unitOf, unitsLeft, type Choice } from "@/lib/sale";
import { useStore } from "@/lib/store";
import { inMiniApp } from "@/lib/telegram";
import { useRouter } from "next/navigation";
import { FEATURES, merge, TYPES, type Config, type FeatureId, type Saved } from "./config";
import { TEXTS, type TextKey } from "./texts";

export type Screen = "home" | "catalog" | "map" | "cart" | "orders" | "profile" | "product" | "pickup";
export type Sheet = "fridge" | "signin" | "pay";
export type Nav = { s: Screen; id?: string; v?: string; cat?: string; sheet?: Sheet };
export type Order = ApiOrder;
export const LIVE = ["awaiting_payment", "paid", "preparing", "ready"];
/** Doors the customer still has to empty. */
export const doorsOf = (o: Order) => (o.doors ?? []).filter((d) => d.status !== "collected");
/** Something of this order can be collected now, perhaps while the rest is still being baked. */
export const canCollect = (o: Order) => LIVE.includes(o.status) && (o.status === "ready" || (!!o.qr && doorsOf(o).length > 0));

type App = {
  cfg: Config; on: (f: FeatureId) => boolean; testLogin: boolean;
  /** False on a test site without its own bot yet: nobody would answer there. */
  telegram: boolean;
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
const START: Nav = { s: "home" };
const readNav = (q: URLSearchParams): Nav => {
  const s = q.get("s") as Screen, get = (k: string) => q.get(k) ?? undefined;
  return { s: SCREENS.includes(s) ? s : "home", id: get("id"), v: get("v"), cat: get("cat"), sheet: get("sheet") as Sheet | undefined };
};
export const isWide = () => window.matchMedia("(min-width: 641px)").matches;
/** On a computer the website keeps its own wide pages for everything past the home page. */
const sitePage = (n: Nav) => (n.s === "product" && n.id ? productHref(n.id) : n.s === "map" ? "/points/" : n.s === "catalog" ? `/catalog/${TYPES.find((t) => t.id === n.cat)?.cat ? `?cat=${n.cat}` : ""}` : n.s === "pickup" ? "/orders/" : `/${n.s}/`);

const CACHE = "co.app"; // last design seen, so the app opens in the right colours before the network answers
const readJson = <T,>(key: string, none: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? "") as T; } catch { return none; } };

export function AppProvider({ website, children }: { website: boolean; children: ReactNode }) {
  const { l, user, pointId, catalogStatus, catalogVersion, stock } = useStore();
  const [saved, setSaved] = useState<Saved | null>(null);
  const [testLogin, setTestLogin] = useState(false);
  const [telegram, setTelegram] = useState(true);
  const [site, setSite] = useState(website);
  const [favs, setFavs] = useState<string[]>([]);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [ordersError, setOrdersError] = useState(false);
  const router = useRouter();
  const { nav, go, back } = useUrlNav(START, readNav, useCallback((n: Nav) => {
    if (!site || n.s === "home" || n.sheet || !isWide()) return false;
    router.push(sitePage(n));
    return true;
  }, [site, router]));

  useEffect(() => {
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
      api<{ config: Saved; testLogin: boolean; telegram?: boolean }>("/app/config").then((r) => {
        setSaved(r.config); setTestLogin(r.testLogin); setTelegram(r.telegram !== false);
        localStorage.setItem(CACHE, JSON.stringify(r.config));
      }).catch(() => {}); // keep the last design
  }, [website]);

  const cfg = useMemo(() => merge(saved), [saved]);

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
    cfg, testLogin, telegram, nav, go, back, sheet, site, fridgeId, favs, orders, ordersError, loadOrders,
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
export function useProducts() {
  const { l, lang, stock } = useStore();
  const { tx, fridgeId } = useApp();
  const region = points.find((p) => p.id === fridgeId)?.region;
  const soldHere = (p: Product) => !!supplierById(p.supplier)?.regions.includes(region ?? "");
  const left = (p: Product, v: Choice) => unitsLeft(stock, fridgeId, p, v);
  const canBuy = (p: Product, v: Choice) => soldHere(p) && left(p, v) > 0;
  const price = (p: Product, v: Choice) => formatPrice(unitOf(p, v)!.price, lang);
  /** "Ready tomorrow" for a cake baked to order. */
  const bakeWhen = (p: Product) => { const n = bakeDays([supplierById(p.supplier)]); return n > 2 ? tx("readyOn", { d: fmtDay(dayIn(n), lang) }) : tx(n === 1 ? "tomorrow" : "dayAfter"); };
  const choices = (p: Product) => choicesOf(p, stock, fridgeId).filter((v) => canBuy(p, v));
  const info = (p: Product) => {
    const readyV = soldHere(p) ? readyIn(stock, fridgeId, p) : undefined;
    const bakeV: Choice | undefined = p.preorder && unitOf(p, "whole") && canBuy(p, "whole") ? "whole" : undefined;
    const v = readyV ?? bakeV ?? choicesOf(p, stock, fridgeId)[0];
    return {
      v, ready: !!readyV, bake: !!bakeV, gone: !readyV && !bakeV, name: l(p.name).replace(/ \((.+)\)$/, ""), baker: supplierById(p.supplier)?.name ?? "",
      price: v ? `${price(p, v)}${v === "kg" ? ` / 100 ${fmtWeight(1, lang).replace(/^1 /, "")}` : ""}` : "",
      when: readyV ? tx("ready") : bakeV ? bakeWhen(p) : tx("gone"),
    };
  };
  /** Sweets by weight go up by 100 g, or by the bag where the baker packed them; the first tap adds 300 g or one bag. */
  const step = (p: Product, v: Choice) => stepOf(fridgeId, p, v);
  const first = (p: Product, v: Choice) => (v === "kg" && step(p, v) === 1 ? 3 : step(p, v));
  return { info, left, canBuy, price, choices, bakeWhen, soldHere, step, first, find: productById };
}
/** "Whole", "Slice" or "By weight". */
export const kindOf = (v: Choice) => (v === "now" ? "whole" : v);
