"use client";

import Link from "next/link";
import { productsForPoint } from "@/lib/data";
import { useStore } from "@/lib/store";
import { ProductCard } from "@/components/ProductCard";

export default function Home() {
  const { t, pointId } = useStore();
  const popular = productsForPoint(pointId).slice(0, 4);

  return (
    <div className="container">
      <div className="hero">
        <div>
          <h1>Cake<span>Out</span> 🍰</h1>
          <p>{t("tagline")}</p>
          <div className="actions">
            <Link href="/points/" className="btn">📍 {t("hero_cta")}</Link>
            <Link href="/catalog/" className="btn ghost">{t("hero_cta2")}</Link>
          </div>
        </div>
        <div className="hero-art" aria-hidden>🎂</div>
      </div>

      <section>
        <div className="section-head"><h2>{t("how_title")}</h2></div>
        <div className="steps">
          {([1, 2, 3] as const).map((n) => (
            <div className="step" key={n}>
              <div className="num">{n}</div>
              <h3>{t(`how_${n}_t`)}</h3>
              <p>{t(`how_${n}_d`)}</p>
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="section-head">
          <h2>{t("popular")}</h2>
          <Link href="/catalog/" className="link">{t("see_all")} →</Link>
        </div>
        <div className="grid">
          {popular.map((p) => <ProductCard key={p.id} product={p} />)}
        </div>
      </section>

      <section>
        <div className="cta">
          <div>
            <h2>{t("supplier_title")}</h2>
            <p>{t("supplier_text")}</p>
          </div>
          <a className="btn" href="https://t.me/" rel="noopener">{t("supplier_cta")}</a>
        </div>
      </section>
    </div>
  );
}
