"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { LANGS, type Lang, type L10n } from "./data";
import { translate, type Key } from "./i18n";
import { toCyrillic } from "./translit";
import { miniAppUser, type TgUser } from "./telegram";
import { api, apiEnabled, loadCatalog, loadStock, setToken, type ApiUser } from "./api";
import { cartKey, demoStock, parseKey, type StockMap } from "./sale";

type Cart = Record<string, number>; // cart key ("id", "id|now", "id|portion", "id|kg") -> qty (kg: 100 g units)

type Store = {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: Key, vars?: Record<string, string | number>) => string;
  l: (v: L10n) => string;
  pointId: string | null;
  setPointId: (id: string | null) => void;
  cart: Cart;
  add: (key: string, n?: number) => void;
  setQty: (id: string, qty: number) => void;
  clear: () => void;
  count: number;
  user: TgUser | null;
  setUser: (u: TgUser | null) => void;
  toast: string | null;
  showToast: (msg: string) => void;
  /** Sign in with data from the Telegram Login Widget (verified by the API when it's enabled). */
  signInWidget: (data: TgUser & Record<string, unknown>) => Promise<void>;
  signOut: () => void;
  /** Bumped when the live catalog arrives, so everything re-renders. */
  catalogVersion: number;
  /** demo = no API configured; loading / ready / error = live catalog state. */
  catalogStatus: "demo" | "loading" | "ready" | "error";
  retryCatalog: () => void;
  /** Stock left in each fridge (pieces; grams for kg). */
  stock: StockMap;
  refreshStock: () => void;
};

export const fromApiUser = (u: ApiUser): TgUser => ({
  id: u.tg_id, first_name: u.first_name, last_name: u.last_name ?? undefined, username: u.username ?? undefined, photo_url: u.photo_url ?? undefined, role: u.role,
});

const Ctx = createContext<Store | null>(null);

function usePersisted<T>(key: string, initial: T): [T, (v: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(initial);
  const first = useRef(true);
  useEffect(() => {
    const raw = localStorage.getItem(key);
    // A damaged value must not stop the app from opening.
    try { if (raw) setValue(JSON.parse(raw)); } catch { console.warn(`Ignored a damaged saved value: ${key}`); }
  }, [key]);
  useEffect(() => {
    // The first run still holds the starting value: writing it would replace what the customer saved.
    if (first.current) first.current = false;
    else localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);
  return [value, setValue];
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = usePersisted<Lang>("co.lang", "uz");
  const [pointId, setPointId] = usePersisted<string | null>("co.point", null);
  const [cart, setCart] = usePersisted<Cart>("co.cart", {});
  const [user, setUser] = usePersisted<TgUser | null>("co.user", null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const showToast = (msg: string) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  };

  const [catalogVersion, setCatalogVersion] = useState(0);
  const [catalogStatus, setCatalogStatus] = useState<Store["catalogStatus"]>(apiEnabled ? "loading" : "demo");
  const fetchCatalog = () => {
    setCatalogStatus("loading");
    loadCatalog()
      .then(() => { setCatalogVersion((v) => v + 1); setCatalogStatus("ready"); })
      .catch((e) => { console.warn("catalog", e); setCatalogStatus("error"); });
  };
  const [stock, setStock] = useState<StockMap>({});
  const refreshStock = () => {
    if (!apiEnabled) return setStock(demoStock());
    loadStock().then(setStock).catch((e) => console.warn("stock", e));
  };
  // Fridge stock: on load, then every minute so "portions left" stays honest.
  useEffect(() => {
    refreshStock();
    const timer = setInterval(refreshStock, 60000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogVersion]);

  // Live catalog from the API (demo data stays if the API is off or unreachable).
  // biome-ignore lint/correctness/useExhaustiveDependencies: load the catalog once on mount
  useEffect(() => {
    if (!apiEnabled) return;
    fetchCatalog();
  }, []);

  // Opened as the Telegram Mini App: sign in automatically with the Telegram account.
  useEffect(() => {
    miniAppUser().then(async (m) => {
      if (!m) return;
      if (!apiEnabled) return setUser(m.user);
      try {
        const r = await api<{ token: string; user: ApiUser }>("/auth/webapp", { body: { initData: m.initData } });
        setToken(r.token);
        setUser(fromApiUser(r.user));
      } catch (e) {
        console.warn("webapp auth", e);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Refresh the signed-in user's role (e.g. just approved as a partner); drop a dead session.
  useEffect(() => {
    if (!apiEnabled || !localStorage.getItem("co.token")) return;
    api<{ user: ApiUser; owner: { points: number } | null; staffOf?: { id: string } | null }>("/me")
      .then((r) => setUser({ ...fromApiUser(r.user), owner: !!r.owner, staff: !!r.staffOf }))
      .catch((e) => { if (e?.status === 401) { setToken(null); setUser(null); } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signInWidget = async (data: TgUser & Record<string, unknown>) => {
    if (!apiEnabled) return setUser({ id: data.id, first_name: data.first_name, last_name: data.last_name, username: data.username, photo_url: data.photo_url });
    const r = await api<{ token: string; user: ApiUser }>("/auth/telegram", { body: data });
    setToken(r.token);
    setUser(fromApiUser(r.user));
  };
  const signOut = () => { setToken(null); setUser(null); };

  useEffect(() => {
    document.documentElement.lang = LANGS.find((x) => x.id === lang)?.html ?? "uz";
  }, [lang]);

  const update = (id: string, fn: (qty: number) => number) =>
    setCart((prev) => {
      const next = { ...prev };
      const qty = fn(prev[id] ?? 0);
      if (qty <= 0) delete next[id];
      else next[id] = qty;
      return next;
    });
  const setQty = (id: string, qty: number) => update(id, () => qty);

  const store: Store = {
    lang,
    setLang,
    t: (key, vars) => translate(lang, key, vars),
    l: (v) => (lang === "cy" ? v.cy ?? toCyrillic(v.uz) : v[lang] || v.uz), // a baker may write the name in Uzbek only
    pointId,
    setPointId,
    cart,
    add: (key, n = 1) => {
      // A ready cake and the same cake baked to order can't be in one order, so the later choice counts.
      const { id, variant } = parseKey(key);
      if (variant === "now" || variant === "whole") setQty(cartKey(id, variant === "now" ? "whole" : "now"), 0);
      update(key, (q) => q + n);
    },
    setQty,
    clear: () => setCart({}),
    // A by-weight line counts as one item, whatever its grams.
    count: Object.entries(cart).reduce((a, [k, q]) => a + (parseKey(k).variant === "kg" ? 1 : q), 0),
    user,
    setUser,
    toast,
    showToast,
    signInWidget,
    signOut,
    catalogVersion,
    catalogStatus,
    retryCatalog: fetchCatalog,
    stock,
    refreshStock,
  };

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside StoreProvider");
  return s;
}
