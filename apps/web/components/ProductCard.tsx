"use client";

import Link from "next/link";
import { useState } from "react";
import { formatPrice, isAvailableAt, readiness, supplierById, type Product } from "@/lib/data";
import { useStore } from "@/lib/store";
import { compositions, nutritionFor } from "@/lib/composition";

export const thumbBg = (hue: number) =>
  `linear-gradient(135deg, hsl(${hue} 90% 92%), hsl(${(hue + 25) % 360} 85% 82%))`;

export function ProductCard({ product }: { product: Product }) {
  const { t, l, lang, add, pointId } = useStore();
  const [justAdded, setJustAdded] = useState(false);
  const available = isAvailableAt(product, pointId);
  const r = readiness(product);
  const s = supplierById(product.supplier);
  const comp = compositions[product.id];

  return (
    <div className={`card ${available ? "" : "dim"}`}>
      <Link href={`/product/${product.id}/`}>
        <div className="thumb" style={{ background: thumbBg(product.hue) }}>
          <span className={`tag ${product.preorder ? "pre" : "stock"}`}>
            {product.preorder ? t("preorder") : t("in_stock")}
          </span>
          {product.emoji}
        </div>
      </Link>
      <div className="card-body">
        <Link href={`/product/${product.id}/`}><h3>{l(product.name)}</h3></Link>
        <span className="meta">{s.name} · ★ {s.rating}</span>
        <span className="meta">🕒 {t(`ready_${r.key}`, { t: r.time })}</span>
        {comp && <span className="meta">🔥 {t("kcal_per_portion", { k: nutritionFor(comp, "portion").kcal })}</span>}
        <div className="card-foot">
          <span className="price">{formatPrice(product.price, lang)}</span>
          <button
            className="btn small"
            disabled={!available}
            onClick={() => {
              add(product.id);
              setJustAdded(true);
              setTimeout(() => setJustAdded(false), 1200);
            }}
          >
            {justAdded ? t("added") : t("add")}
          </button>
        </div>
      </div>
    </div>
  );
}
