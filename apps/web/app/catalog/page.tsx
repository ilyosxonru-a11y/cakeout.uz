"use client";

import { useEffect, useState } from "react";
import { categories, productsForPoint } from "@/lib/data";
import { useStore } from "@/lib/store";
import { CatalogGate } from "@/components/CatalogGate";
import { ProductCard } from "@/components/ProductCard";
import { PointSelect } from "@/components/PointSelect";
import { Icon } from "@/components/Icon";

export default function Catalog() {
  const { t, l, pointId } = useStore();
  const [cat, setCat] = useState<string | null>(null);
  // Category tiles on the home page link here with ?cat=… (static export: read it on the client).
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("cat");
    if (c && categories.some((x) => x.id === c)) setCat(c);
  }, []);
  const list = productsForPoint(pointId).filter((p) => !cat || p.category === cat);

  return (
    <div className="container">
      <div className="page-head">
        <h1>{t("nav_catalog")}</h1>
      </div>
      <div className="toolbar">
        <PointSelect />
        <div className="chips">
          <button className={`chip ${cat === null ? "on" : ""}`} onClick={() => setCat(null)}>{t("all")}</button>
          {categories.map((c) => (
            <button key={c.id} className={`chip ${cat === c.id ? "on" : ""}`} onClick={() => setCat(c.id)}>{l(c.name)}</button>
          ))}
        </div>
      </div>
      <CatalogGate>
      {list.length ? (
        <div className="grid">{list.map((p) => <ProductCard key={p.id} product={p} />)}</div>
      ) : (
        <div className="empty">
          <div className="empty-ico"><Icon name="pin" size={34} /></div>
          <p>{t("no_products")}</p>
        </div>
      )}
      </CatalogGate>
    </div>
  );
}
