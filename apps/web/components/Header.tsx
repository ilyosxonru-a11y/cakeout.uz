"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStore } from "@/lib/store";
import { LANGS, pointById, type Lang } from "@/lib/data";
import { Icon } from "./Icon";
import { SignIn } from "./Telegram";

export function BrandMark({ size = 36 }: { size?: number }) {
  // A cake slice: the brand's mark.
  return (
    <span className="brand-mark" style={{ width: size, height: size }} aria-hidden>
      <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 19.5h18v-7L12 6 3 12.5Z" />
        <path d="M3 15.5h18" />
        <path d="M12 6V3.5" />
        <circle cx="12" cy="3" r=".6" fill="currentColor" />
      </svg>
    </span>
  );
}

export function Header() {
  const { t, l, lang, setLang, count, pointId } = useStore();
  const path = usePathname();
  const cls = (href: string) => (path.startsWith(href) ? "active" : "");
  const point = pointId ? pointById(pointId) : undefined;

  return (
    <header className="header">
      <div className="container">
        <Link href="/" className="brand" aria-label="CakeOut">
          <BrandMark />
          <span className="brand-name">Cake<span>Out</span></span>
        </Link>
        <nav className="nav">
          <Link href="/catalog/" className={cls("/catalog")}>{t("nav_catalog")}</Link>
          <Link href="/points/" className={cls("/points")}>{t("nav_points")}</Link>
          <Link href="/providers/" className={cls("/providers")}>{t("prov_nav")}</Link>
        </nav>
        <div className="header-right">
          <Link href="/points/" className="point-chip" title={t("pickup_point")}>
            <Icon name="pin" size={18} />
            <span>{point ? l(point.name) : t("choose_point")}</span>
          </Link>
          <label className="lang" title="Language">
            <Icon name="globe" size={16} />
            <select value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label="Language / Til / Язык">
              {LANGS.map((x) => (
                <option key={x.id} value={x.id}>{x.label} · {x.name}</option>
              ))}
            </select>
            <span aria-hidden>{LANGS.find((x) => x.id === lang)?.label}</span>
          </label>
          <SignIn />
          <Link href="/cart/" className="cart-btn" aria-label={t("nav_cart")}>
            <Icon name="cart" size={18} />
            <span className="label">{t("nav_cart")}</span>
            {count > 0 && <span className="badge">{count}</span>}
          </Link>
        </div>
      </div>
    </header>
  );
}
