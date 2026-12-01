"use client";

import Link from "next/link";
import { useState } from "react";
import { formatPrice, isAvailableAt, photoUrl, productHref, readiness, supplierById, type Product } from "@/lib/data";
import { useStore } from "@/lib/store";
import { compositions, nutritionFor } from "@/lib/composition";
import { Icon } from "./Icon";

export function Photo({ id, alt, w, h, className, priority }: { id: string; alt: string; w: number; h: number; className?: string; priority?: boolean }) {
  return (
    <img
      className={className}
      src={photoUrl(id, w, h)}
      srcSet={`${photoUrl(id, w, h)} 1x, ${photoUrl(id, w * 2, h * 2)} 2x`}
      alt={alt}
      width={w}
      height={h}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
    />
  );
}

export function ProductCard({ product }: { product: Product }) {
  const { t, l, lang, add, pointId } = useStore();
  const [justAdded, setJustAdded] = useState(false);
  const available = isAvailableAt(product, pointId);
  const r = readiness(product);
  const s = supplierById(product.supplier);
  const comp = compositions[product.id];
  const href = productHref(product.id);

  return (
    <article className={`card ${available ? "" : "dim"}`}>
      <Link href={href} className="card-photo">
        <Photo id={product.photo} alt={l(product.name)} w={480} h={360} />
        <span className={`tag ${product.preorder ? "pre" : "stock"}`}>{product.preorder ? t("preorder") : t("in_stock")}</span>
        {!available && <span className="tag off">{t("not_here_short")}</span>}
      </Link>
      <div className="card-body">
        <div className="card-supplier">
          <span>{s.name}</span>
          {s.rating > 0 ? <span className="rate"><Icon name="star" size={13} />{s.rating}</span> : <span className="rate">{t("ss_new")}</span>}
        </div>
        <Link href={href}><h3>{l(product.name)}</h3></Link>
        <div className="card-facts">
          <span className="meta"><Icon name="clock" size={14} />{t(`ready_${r.key}`, { t: r.time })}</span>
          {comp?.per100g && <span className="meta"><Icon name="flame" size={14} />{t("kcal_per_portion", { k: nutritionFor(comp, "portion")!.kcal })}</span>}
        </div>
        <div className="card-foot">
          <span className="price">{formatPrice(product.price, lang)}</span>
          <button
            className={`add ${justAdded ? "done" : ""}`}
            disabled={!available}
            aria-label={`${t("add")}: ${l(product.name)}`}
            onClick={() => {
              add(product.id);
              setJustAdded(true);
              setTimeout(() => setJustAdded(false), 1200);
            }}
          >
            <Icon name={justAdded ? "check" : "plus"} size={20} />
          </button>
        </div>
      </div>
    </article>
  );
}
