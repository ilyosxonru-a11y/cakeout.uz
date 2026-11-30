"use client";

import Link from "next/link";
import { useStore } from "@/lib/store";
import { regions } from "@/lib/data";
import { BrandMark } from "./Header";
import { Icon } from "./Icon";
import { TgLink } from "./Telegram";
import { TG } from "@/lib/telegram";

export function Footer() {
  const { t, l } = useStore();
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <Link href="/" className="brand">
              <BrandMark size={32} />
              <span className="brand-name">Cake<span>Out</span></span>
            </Link>
            <p className="footer-about">{t("footer_about")}</p>
          </div>
          <div>
            <h4>{t("footer_shop")}</h4>
            <ul>
              <li><Link href="/catalog/">{t("nav_catalog")}</Link></li>
              <li><Link href="/points/">{t("nav_points")}</Link></li>
              <li><Link href="/cart/">{t("nav_cart")}</Link></li>
            </ul>
          </div>
          <div>
            <h4>{t("nav_points")}</h4>
            <ul>
              {regions.map((r) => <li key={r.id}><Link href="/points/">{l(r.name)}</Link></li>)}
            </ul>
          </div>
          <div>
            <h4>{t("footer_contact")}</h4>
            <ul>
              <li><TgLink target="bot"><Icon name="send" size={14} style={{ display: "inline", verticalAlign: "-2px", marginRight: 6 }} />@{TG.bot.username}</TgLink></li>
              <li><TgLink target="channel">{t("tg_channel_t")} · @{TG.channel.username}</TgLink></li>
              <li><TgLink target="group">{t("tg_group_t")} · @{TG.group.username}</TgLink></li>
              <li><TgLink target="bot" start="partner">{t("supplier_cta")}</TgLink></li>
            </ul>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} CakeOut · {t("footer")} · {t("demo_footer")}</span>
          <span>cakeout.uz</span>
        </div>
      </div>
    </footer>
  );
}
