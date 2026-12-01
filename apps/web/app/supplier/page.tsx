"use client";

// Supplier (bakery) profile: who they are, where they deliver, and everything they sell. /supplier/?id=<id>
import Link from "next/link";
import { useEffect, useState } from "react";
import { products, regions, suppliers } from "@/lib/data";
import { useStore } from "@/lib/store";
import { ProductCard } from "@/components/ProductCard";
import { CatalogGate } from "@/components/CatalogGate";
import { Icon } from "@/components/Icon";

export default function SupplierPage() {
  const { t, l } = useStore();
  const [id, setId] = useState<string | null>(null);
  useEffect(() => setId(new URLSearchParams(window.location.search).get("id")), []);
  return (
    <div className="container">
      <CatalogGate>
        <SupplierBody id={id} t={t} l={l} />
      </CatalogGate>
    </div>
  );
}

function SupplierBody({ id, t, l }: { id: string | null; t: ReturnType<typeof useStore>["t"]; l: ReturnType<typeof useStore>["l"] }) {
  if (id === null) return null;
  const s = suppliers.find((x) => x.id === id);
  if (!s) {
    return (
      <div className="empty">
        <p className="muted">{t("not_found")}</p>
        <Link href="/catalog/" className="btn">{t("to_catalog")}</Link>
      </div>
    );
  }
  const mine = products.filter((p) => p.supplier === s.id);
  const where = s.regions.map((r) => regions.find((x) => x.id === r)).filter((r) => !!r).map((r) => l(r!.name)).join(" · ");
  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb"><Link href="/catalog/">{t("nav_catalog")}</Link><span>/</span><span>{s.name}</span></nav>
      <div className="supplier-hero">
        <div className="supplier-avatar big"><Icon name="chef" size={34} /></div>
        <div>
          <h1>{s.name}</h1>
          <div className="supplier-facts">
            <span>{s.rating > 0 ? <><Icon name="star" size={15} style={{ color: "var(--honey)", fill: "var(--honey)" }} /> {s.rating}</> : t("ss_new")}</span>
            <span>{s.orders} {t("orders")}</span>
            {where && <span><Icon name="pin" size={14} /> {where}</span>}
            <span><Icon name="clock" size={14} /> {t("order_before", { h: s.cutoffHour })}</span>
          </div>
        </div>
      </div>
      <h2 className="rf-h">{t("sp_products", { n: mine.length })}</h2>
      {mine.length ? <div className="grid">{mine.map((p) => <ProductCard key={p.id} product={p} />)}</div> : <p className="muted">{t("no_products")}</p>}
    </>
  );
}
