"use client";

// CakeOut Hamkor, the app for bakeries. The same code runs as the Telegram mini app, the Android app and cakeout.uz/partner/.
import type { CSSProperties, ReactNode } from "react";
import { Ico, type IcoName } from "@/kit/icons";
import { useBackButton, useBarColor } from "@/kit/phone";
import { themeVars } from "@/kit/theme";
import { useStore } from "@/lib/store";
import { BakerProvider, useBaker, useOrders, type Screen } from "./state";
import { Add } from "./screens/Add";
import { Load } from "./screens/Load";
import { BookSheet, MapScreen } from "./screens/Map";
import { Menu } from "./screens/Menu";
import { Money } from "./screens/Money";
import { Orders, OrderSheet, RejectSheet } from "./screens/Orders";
import { Help, Profile } from "./screens/Profile";
import { Start } from "./screens/Start";
import { Today } from "./screens/Today";
import "@/kit/look.css";
import "./baker.css";

const SCREENS: Record<Screen, () => ReactNode> = { today: Today, orders: Orders, map: MapScreen, menu: Menu, money: Money, profile: Profile, help: Help, load: Load, add: Add };
/** The tabs at the bottom, in order. Staff see no prices, menu or income. */
const TABS = ["today", "orders", "map", "menu", "money"] as const, STAFF_TABS = ["today", "map", "orders"] as const;
const ICON: Record<(typeof TABS)[number], IcoName> = { today: "home", orders: "orders", map: "pin", menu: "cake", money: "money" };

export const BakerApp = () => <BakerProvider><Shell /></BakerProvider>;

function Shell() {
  const { toast } = useStore();
  const { access, nav, go, back, tx, owner, theme } = useBaker();
  const { fresh } = useOrders();
  const list: readonly (typeof TABS)[number][] = owner ? TABS : STAFF_TABS;
  const ok = access === "ok", tabs = ok && (list as readonly string[]).includes(nav.s), Page = ok ? SCREENS[nav.s] : Start;
  useBarColor("#ffffff");
  useBackButton(ok && (!tabs || !!nav.sheet), back);
  return (
    <div className={`ca app ba ${ok ? `on-${nav.s}` : ""} ${tabs ? "has-tabs" : ""}`} style={themeVars(theme) as CSSProperties}>
      <Page key={ok ? `${nav.s}|${nav.s === "load" || nav.s === "add" ? nav.id : ""}` : "start"} />
      {tabs && (
        <nav className={`ca-tabs ${owner ? "" : "three"}`} aria-label="CakeOut Hamkor">{list.map((id) => (
          <button key={id} className={id === "map" ? "mid" : undefined} aria-current={nav.s === id ? "page" : undefined} onClick={() => go({ s: id })}><span className="ic"><Ico n={ICON[id]} size={id === "map" ? 27 : 25} w={1.9} fill={nav.s === id && id !== "map" ? "var(--brand-mid)" : "none"} /></span><span>{tx(id)}</span>{id === "orders" && fresh.length > 0 && <i>{fresh.length}</i>}</button>
        ))}</nav>
      )}
      {ok && nav.sheet === "order" && <OrderSheet />}
      {ok && nav.sheet === "reject" && <RejectSheet />}
      {ok && nav.sheet === "book" && <BookSheet />}
      {toast && <div className="ca-toast" role="status">{toast}</div>}
    </div>
  );
}
