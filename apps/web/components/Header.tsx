"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStore } from "@/lib/store";
import { LANGS, type Lang } from "@/lib/data";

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
          <label className="lang" title="Language">
            <span aria-hidden>🌐</span>
            <select value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label="Language / Til / Язык">
              {LANGS.map((x) => (
                <option key={x.id} value={x.id}>{x.label} · {x.name}</option>
              ))}
            </select>
            <span className="lang-code" aria-hidden>{LANGS.find((x) => x.id === lang)?.label}</span>
          </label>
        </nav>
      </div>
    </header>
  );
}
