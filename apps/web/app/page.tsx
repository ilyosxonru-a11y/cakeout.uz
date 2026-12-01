"use client";

import Link from "next/link";
import { categories, HERO_PHOTO, pointById, points, products, productsForPoint, suppliers } from "@/lib/data";
import { useStore } from "@/lib/store";
import { Photo, ProductCard } from "@/components/ProductCard";
import { Icon, type IconName } from "@/components/Icon";
import { MapHero } from "@/components/MapHero";
import { CatalogGate } from "@/components/CatalogGate";
import { TelegramHub } from "@/components/Telegram";

const STEP_ICONS: IconName[] = ["pin", "cart", "ticket"];

export default function Home() {
  const { t, l, pointId, catalogStatus } = useStore();
  const live = catalogStatus === "ready" || catalogStatus === "demo";
  const popular = productsForPoint(pointId).slice(0, 8);
  // Average over bakers that already have ratings (new partners start at 0).
  const rated = suppliers.filter((s) => s.rating > 0);
  const rating = rated.length ? (rated.reduce((a, s) => a + s.rating, 0) / rated.length).toFixed(1) : "—";
  const ticketPoint = (pointId && pointById(pointId)) || points[0];

  return (
    <div className="container">
      <div className="hero">
        <div>
          <div className="eyebrow">{t("hero_eyebrow")}</div>
          <h1>{t("hero_title")}</h1>
          <p className="hero-lead">{t("tagline")}</p>
          <div className="actions">
            <Link href="/catalog/" className="btn">{t("hero_cta2")} <Icon name="arrow" size={18} /></Link>
            <a href="#map" className="btn ghost"><Icon name="pin" size={18} /> {t("hero_cta")}</a>
          </div>
          <div className="stats">
            <div className="stat"><b>{live ? `${suppliers.length}+` : "…"}</b><span>{t("stat_bakers")}</span></div>
            <div className="stat"><b>{live ? points.length : "…"}</b><span>{t("stat_points")}</span></div>
            <div className="stat"><b>{live ? rating : "…"}</b><span>{t("stat_rating")}</span></div>
          </div>
        </div>

        <div className="hero-visual">
          <div className="hero-photo">
            <Photo id={HERO_PHOTO} alt="" w={720} h={900} priority />
          </div>
          <div className="rating-pill"><Icon name="star" size={16} /> {rating}</div>
          {/* The pickup ticket: what the customer gets when the order lands in the locker */}
          <div className="ticket" aria-hidden>
            <div className="ticket-head"><span className="ok"><Icon name="check" size={15} /></span>{t("ticket_title")}</div>
            <div className="ticket-code">684 158</div>
            <div className="ticket-foot"><span>{l(ticketPoint.name)}</span><span>{t("ticket_cell")} B-12</span></div>
          </div>
        </div>
      </div>

      <CatalogGate rows={2}>
      <section id="map" className="map-section">
        <div className="section-head">
          <div>
            <h2>{t("map_section")}</h2>
            <p>{t("points_count", { n: points.length })} · {t("map_hint")}</p>
          </div>
        </div>
        <MapHero />
      </section>

      <section>
        <div className="section-head"><h2>{t("categories")}</h2></div>
        <div className="cats">
          {categories.map((c) => (
            <Link key={c.id} href={`/catalog/?cat=${c.id}`} className="cat">
              <Photo id={c.photo} alt="" w={480} h={360} />
              <div className="cat-label">
                <b>{l(c.name)}</b>
                <span>{t("cat_count", { n: products.filter((p) => p.category === c.id).length })}</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <div className="section-head">
          <h2>{t("popular")}</h2>
          <Link href="/catalog/" className="link">{t("see_all")} <Icon name="arrow" size={16} /></Link>
        </div>
        <div className="grid">
          {popular.map((p) => <ProductCard key={p.id} product={p} />)}
        </div>
      </section>

      <section>
        <div className="section-head"><h2>{t("how_title")}</h2></div>
        <div className="steps">
          {([1, 2, 3] as const).map((n, i) => (
            <div className="step" key={n}>
              <div className="step-icon"><Icon name={STEP_ICONS[i]} size={26} /></div>
              <h3>{t(`how_${n}_t`)}</h3>
              <p>{t(`how_${n}_d`)}</p>
            </div>
          ))}
        </div>
      </section>

      <section>
        <TelegramHub />
      </section>

      <section>
        <div className="cta">
          <div className="cta-text">
            <div className="eyebrow" style={{ color: "#f3a3b6" }}>CakeOut Partners</div>
            <h2>{t("supplier_title")}</h2>
            <p>{t("supplier_text")}</p>
            <Link href="/providers/" className="btn">{t("supplier_cta")} <Icon name="arrow" size={18} /></Link>
          </div>
          <div className="cta-photo">
            <Photo id="1583338917451-face2751d8d5" alt="" w={720} h={540} />
          </div>
        </div>
      </section>
      </CatalogGate>
    </div>
  );
}
