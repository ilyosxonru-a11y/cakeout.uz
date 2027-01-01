"use client";

// The customer app. The same code runs as: the Telegram mini app, the Android app (/app/) and the cakeout.uz home page (/).
import { useEffect, type CSSProperties, type ReactNode } from "react";
import { useStore } from "@/lib/store";
import { themeVars } from "./config";
import { Sheets } from "./Sheets";
import { AppProvider, useApp, type Screen } from "./state";
import { Ico } from "./ui";
import { Catalog, Product } from "./screens/Browse";
import { Cart } from "./screens/Cart";
import { Home } from "./screens/Home";
import { MapScreen } from "./screens/Map";
import { Orders, Pickup } from "./screens/Orders";
import { Profile } from "./screens/Profile";
import "./app.css";

const SCREENS: Record<Screen, () => ReactNode> = { home: Home, catalog: Catalog, map: MapScreen, product: Product, cart: Cart, orders: Orders, pickup: Pickup, profile: Profile };
/** The tabs at the bottom, in order. */
const TABS = ["home", "catalog", "map", "cart", "orders"] as const;

export const CustomerApp = ({ website = false }: { website?: boolean }) => <AppProvider website={website}><Shell /></AppProvider>;

function Shell() {
  const { count, toast } = useStore();
  const { cfg, nav, go, back, tx, site } = useApp();
  const tabs = (TABS as readonly string[]).includes(nav.s), Page = SCREENS[nav.s];
  // In Telegram: colour its top bar and use its own back arrow.
  const bar = nav.s === "pickup" ? cfg.theme.brand : "#ffffff", deep = !tabs || !!nav.sheet;
  useEffect(() => {
    const wa = window.Telegram?.WebApp as { setHeaderColor?: (c: string) => void; BackButton?: { show(): void; hide(): void; onClick(f: () => void): void; offClick(f: () => void): void } } | undefined;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bar);
    try { wa?.setHeaderColor?.(bar); } catch { /* old Telegram */ }
    if (!deep || !wa?.BackButton) return;
    const b = wa.BackButton;
    b.show(); b.onClick(back);
    return () => { b.offClick(back); b.hide(); };
  }, [bar, deep, back]);
  // The website hides its footer on phones once past the home page (globals.css).
  useEffect(() => { document.body.dataset.screen = nav.s; return () => { delete document.body.dataset.screen; }; }, [nav.s]);
  return (
    <div className={`ca ${site ? "site" : "app"} on-${nav.s} ${tabs ? "has-tabs" : ""}`} style={themeVars(cfg.theme) as CSSProperties}>
      <Page key={`${nav.s}|${nav.id ?? ""}|${nav.cat ?? ""}`} />
      {tabs && (
        <nav className="ca-tabs" aria-label="CakeOut">{TABS.map((id) => (
          <button key={id} className={id === "map" ? "mid" : undefined} aria-current={nav.s === id ? "page" : undefined} onClick={() => go({ s: id })}><span className="ic"><Ico n={id === "map" ? "pin" : id} size={id === "map" ? 27 : 25} w={1.9} fill={nav.s === id && id !== "map" ? "var(--brand-mid)" : "none"} /></span><span>{tx(id)}</span>{id === "cart" && count > 0 && <i>{count}</i>}</button>
        ))}</nav>
      )}
      <Sheets />
      {toast && <div className="ca-toast" role="status">{toast}</div>}
    </div>
  );
}
