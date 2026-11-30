"use client";

import Link from "next/link";
import { categories, products, productsForPoint } from "@/lib/data";
import { useStore } from "@/lib/store";
import { Photo, ProductCard } from "@/components/ProductCard";
import { Icon, type IconName } from "@/components/Icon";
import { MapHero } from "@/components/MapHero";
import { TelegramHub } from "@/components/Telegram";

const STEP_ICONS: IconName[] = ["pin", "cart", "ticket"];

export default function Home() {
  const { t, l, pointId } = useStore();
  const popular = productsForPoint(pointId).slice(0, 8);

  return (
    <div className="container">
      <div id="map" className="map-hero-wrap">
        <MapHero />
      </div>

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
    </div>
  );
}
