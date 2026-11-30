"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStore } from "@/lib/store";
import { Icon, type IconName } from "./Icon";
import type { Key } from "@/lib/i18n";

const TABS: { href: string; icon: IconName; label: Key | "home" }[] = [
  { href: "/", icon: "star", label: "home" },
  { href: "/catalog/", icon: "chef", label: "nav_catalog" },
  { href: "/points/", icon: "map", label: "nav_points" },
  { href: "/cart/", icon: "cart", label: "nav_cart" },
];

export function MobileNav() {
  const { t, count } = useStore();
  const path = usePathname();
  return (
    <nav className="mobile-nav" aria-label="Main">
      {TABS.map((tab) => {
        const active = tab.href === "/" ? path === "/" : path.startsWith(tab.href.slice(0, -1));
        return (
          <Link key={tab.href} href={tab.href} className={active ? "active" : ""}>
            <Icon name={tab.icon} size={22} />
            {tab.label === "home" ? "CakeOut" : t(tab.label)}
            {tab.href === "/cart/" && count > 0 && <span className="badge">{count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
