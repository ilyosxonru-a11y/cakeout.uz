"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { LANGS, type Lang, type L10n } from "./data";
import { translate, type Key } from "./i18n";
import { toCyrillic } from "./translit";
import { miniAppUser, type TgUser } from "./telegram";

type Cart = Record<string, number>; // productId -> qty

type Store = {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: Key, vars?: Record<string, string | number>) => string;
  l: (v: L10n) => string;
  pointId: string | null;
  setPointId: (id: string | null) => void;
  cart: Cart;
  add: (id: string) => void;
  setQty: (id: string, qty: number) => void;
  clear: () => void;
  count: number;
  user: TgUser | null;
  setUser: (u: TgUser | null) => void;
  toast: string | null;
  showToast: (msg: string) => void;
};

const Ctx = createContext<Store | null>(null);

function usePersisted<T>(key: string, initial: T): [T, (v: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(initial);
  const loaded = useRef(false);
  useEffect(() => {
    const raw = localStorage.getItem(key);
    if (raw) setValue(JSON.parse(raw));
    loaded.current = true;
  }, [key]);
  useEffect(() => {
    if (loaded.current) localStorage.setItem(key, JSON.stringify(value));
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

  // Opened as the Telegram Mini App: sign in automatically with the Telegram account.
  useEffect(() => {
    miniAppUser().then((u) => u && setUser(u));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    l: (v) => (lang === "cy" ? v.cy ?? toCyrillic(v.uz) : v[lang]),
    pointId,
    setPointId,
    cart,
    add: (id) => update(id, (q) => q + 1),
    setQty,
    clear: () => setCart({}),
    count: Object.values(cart).reduce((a, b) => a + b, 0),
    user,
    setUser,
    toast,
    showToast,
  };

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside StoreProvider");
  return s;
}
