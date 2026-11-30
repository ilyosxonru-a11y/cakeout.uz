"use client";

import { useState } from "react";
import { categories, productsForPoint } from "@/lib/data";
import { useStore } from "@/lib/store";
import { ProductCard } from "@/components/ProductCard";
import { PointSelect } from "@/components/PointSelect";

export default function Catalog() {
  const { t, l, pointId } = useStore();
  const [cat, setCat] = useState<string | null>(null);
  const list = productsForPoint(pointId).filter((p) => !cat || p.category === cat);

  return (
    <div className="container">
      <div className="toolbar">
        <PointSelect />
        <div className="chips">
          <button className={`chip ${cat === null ? "on" : ""}`} onClick={() => setCat(null)}>{t("all")}</button>
          {categories.map((c) => (
            <button key={c.id} className={`chip ${cat === c.id ? "on" : ""}`} onClick={() => setCat(c.id)}>
              {c.emoji} {l(c.name)}
            </button>
          ))}
        </div>
      </div>
      {list.length ? (
        <div className="grid">{list.map((p) => <ProductCard key={p.id} product={p} />)}</div>
      ) : (
        <div className="empty"><p>{t("no_products")}</p></div>
      )}
    </div>
  );
}
