"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStore } from "@/lib/store";

export function Header() {
  const { t, lang, setLang, count } = useStore();
  const path = usePathname();
  const cls = (href: string) => (path.startsWith(href) ? "active" : "");

  return (
    <header className="header">
      <div className="container">
        <Link href="/" className="logo">Cake<span>Out</span></Link>
        <nav className="nav">
          <Link href="/catalog/" className={cls("/catalog")}>{t("nav_catalog")}</Link>
          <Link href="/points/" className={`hide-sm ${cls("/points")}`}>{t("nav_points")}</Link>
          <Link href="/cart/" className={cls("/cart")}>
            🛒<span className="hide-sm"> {t("nav_cart")}</span>
            {count > 0 && <span className="badge">{count}</span>}
          </Link>
          <div className="lang" role="group" aria-label="Language">
            <button className={lang === "uz" ? "on" : ""} onClick={() => setLang("uz")}>UZ</button>
            <button className={lang === "ru" ? "on" : ""} onClick={() => setLang("ru")}>RU</button>
          </div>
        </nav>
      </div>
    </header>
  );
}
