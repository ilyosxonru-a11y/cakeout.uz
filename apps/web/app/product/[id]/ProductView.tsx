"use client";

import Link from "next/link";
import { useState } from "react";
import { categories, formatPrice, isAvailableAt, pointById, productById, readiness, supplierById } from "@/lib/data";
import { useStore } from "@/lib/store";
import { thumbBg } from "@/components/ProductCard";
import { PointSelect } from "@/components/PointSelect";
import { NutritionPanel } from "@/components/NutritionPanel";

export function ProductView({ id }: { id: string }) {
  const { t, l, lang, add, pointId } = useStore();
  const [added, setAdded] = useState(false);
  const p = productById(id)!;
  const s = supplierById(p.supplier);
  const r = readiness(p);
  const cat = categories.find((c) => c.id === p.category)!;
  const available = isAvailableAt(p, pointId);
  const point = pointId ? pointById(pointId) : undefined;

  return (
    <div className="container">
      <div className="pdp">
        <div className="thumb big" style={{ background: thumbBg(p.hue) }}>{p.emoji}</div>
        <div>
          <Link href="/catalog/" className="meta">← {cat.emoji} {l(cat.name)}</Link>
          <h1 style={{ marginTop: 8 }}>{l(p.name)}</h1>
          <div className="price">{formatPrice(p.price, lang)}</div>
          <p>{l(p.description)}</p>

          <div className="info">
            <div className="info-row"><span>{t("supplier")}</span><span>{s.name} · ★ {s.rating} · {s.orders} {t("orders")}</span></div>
            <div className="info-row"><span>{t("weight")}</span><span>{lang === "ru" || lang === "cy" ? p.weight.replace(/\bkg\b/, "кг").replace(/\bg\b/, "г") : p.weight}</span></div>
            <div className="info-row"><span>🕒</span><span>{t(`ready_${r.key}`, { t: r.time })}</span></div>
            {p.preorder && <div className="info-row"><span>{t("preorder")}</span><span>{t("order_before", { h: s.cutoffHour })}</span></div>}
            <div className="info-row"><span>{t("pickup_point")}</span><span>{point ? l(point.name) : "—"}</span></div>
          </div>

          <div style={{ marginTop: 16 }}><PointSelect /></div>
          {!available && <div className="notice">{t("not_here")}</div>}

          <button
            className="btn block"
            style={{ marginTop: 20 }}
            disabled={!available}
            onClick={() => { add(p.id); setAdded(true); setTimeout(() => setAdded(false), 1200); }}
          >
            {added ? t("added") : `${t("add")} · ${formatPrice(p.price, lang)}`}
          </button>

          <NutritionPanel productId={p.id} />
        </div>
      </div>
    </div>
  );
}
