"use client";

import Link from "next/link";
import { useState } from "react";
import { categories, formatPrice, isAvailableAt, pointById, productById, readiness, supplierById } from "@/lib/data";
import { useStore } from "@/lib/store";
import { Photo } from "@/components/ProductCard";
import { PointSelect } from "@/components/PointSelect";
import { NutritionPanel } from "@/components/NutritionPanel";
import { Icon } from "@/components/Icon";
import { TelegramLogo, TgLink } from "@/components/Telegram";
import { apiEnabled } from "@/lib/api";

export function ProductView({ id }: { id: string }) {
  const { t, l, lang, add, pointId, catalogVersion } = useStore();
  const [added, setAdded] = useState(false);
  const [shown, setShown] = useState(0);
  const found = productById(id);
  // While the live catalog loads (or for an unknown id) there's nothing to show yet.
  if (!found || !supplierById(found.supplier)) {
    // Still loading the live catalog → wait; loaded (or demo mode) and still missing → say so.
    const loading = apiEnabled && catalogVersion === 0;
    return (
      <div className="container empty">
        <p className="muted">{loading ? t("loading") : t("not_found")}</p>
        {!loading && <Link href="/catalog/" className="btn">{t("to_catalog")}</Link>}
      </div>
    );
  }
  const p = found;
  const s = supplierById(p.supplier);
  const r = readiness(p);
  const cat = categories.find((c) => c.id === p.category)!;
  const available = isAvailableAt(p, pointId);
  const point = pointId ? pointById(pointId) : undefined;
  const weight = lang === "ru" || lang === "cy" ? p.weight.replace(/\bkg\b/, "кг").replace(/\bg\b/, "г") : p.weight;

  return (
    <div className="container">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link href="/catalog/">{t("nav_catalog")}</Link>
        <span>/</span>
        <Link href={`/catalog/?cat=${cat.id}`}>{l(cat.name)}</Link>
      </nav>
      <div className="pdp">
        <div className="pdp-photo-wrap">
          <div className="pdp-photo">
            <Photo id={(p.photos?.length ? p.photos[shown] : undefined) ?? p.photo} alt={l(p.name)} w={900} h={900} priority />
            <span className={`tag ${p.preorder ? "pre" : "stock"}`}>{p.preorder ? t("preorder") : t("in_stock")}</span>
          </div>
          {(p.photos?.length ?? 0) > 1 && (
            <div className="pdp-thumbs">
              {p.photos!.map((ref, i) => (
                <button key={ref} className={i === shown ? "on" : ""} onClick={() => setShown(i)} aria-label={`${i + 1}`}><Photo id={ref} alt="" w={120} h={120} /></button>
              ))}
            </div>
          )}
        </div>
        <div>
          <h1>{l(p.name)}</h1>
          <div className="price">{formatPrice(p.price, lang)}</div>
          <p className="lead">{l(p.description)}</p>

          <div className="supplier-row">
            <div className="supplier-avatar"><Icon name="chef" size={22} /></div>
            <div style={{ flex: 1 }}>
              <b>{s.name}</b>
              <span className="meta">{t("supplier")} · {s.orders} {t("orders")}</span>
            </div>
            <span className="meta" style={{ color: "var(--ink)", fontWeight: 700 }}>{s.rating > 0 ? <><Icon name="star" size={16} style={{ color: "var(--honey)", fill: "var(--honey)" }} />{s.rating}</> : t("ss_new")}</span>
          </div>

          <div className="facts">
            <div className="fact"><Icon name="clock" size={18} /><div><span>{t("ready_label")}</span><b>{t(`ready_${r.key}`, { t: r.time })}</b></div></div>
            <div className="fact"><Icon name="scale" size={18} /><div><span>{t("weight")}</span><b>{weight}</b></div></div>
            {p.preorder && <div className="fact"><Icon name="chef" size={18} /><div><span>{t("preorder")}</span><b>{t("order_before", { h: s.cutoffHour })}</b></div></div>}
            <div className="fact"><Icon name="pin" size={18} /><div><span>{t("pickup_point")}</span><b>{point ? l(point.name) : "—"}</b></div></div>
          </div>

          <div className="buy">
            <PointSelect />
            {!available && <div className="notice"><Icon name="pin" size={16} />{t("not_here")}</div>}
            <button
              className="btn block"
              disabled={!available}
              onClick={() => { add(p.id); setAdded(true); setTimeout(() => setAdded(false), 1200); }}
            >
              <Icon name={added ? "check" : "cart"} size={18} />
              {added ? t("added") : `${t("add")} · ${formatPrice(p.price, lang)}`}
            </button>
          </div>

          <NutritionPanel productId={p.id} />

          <section className="comp-block reviews">
            <div className="comp-head">
              <h2>{t("reviews")}</h2>
              <span className="meta">0</span>
            </div>
            <div className="reviews-empty">
              <div className="empty-ico" style={{ width: 56, height: 56 }}><Icon name="star" size={24} /></div>
              <p className="muted">{t("reviews_empty")}</p>
            </div>
            <TgLink target="group" className="btn tg block"><TelegramLogo size={20} /> {t("review_btn")}</TgLink>
          </section>
        </div>
      </div>
    </div>
  );
}
