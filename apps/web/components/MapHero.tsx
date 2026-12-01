"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { formatPrice, photoUrl, pointById, points, productHref, productsForPoint, readiness, regions } from "@/lib/data";
import { useStore } from "@/lib/store";
import { Icon } from "./Icon";
import { StockNote } from "./VariantPicker";
import { cartKey, fmtWeight, unitOf, unitsLeft, variantsOf } from "@/lib/sale";
import { compositions } from "@/lib/composition";

const PointsMap = dynamic(() => import("./PointsMap").then((m) => m.PointsMap), {
  ssr: false,
  loading: () => <div className="map-shell hero-map" />,
});

/**
 * Home-page pickup map: a compact map with a side panel. Tapping the map opens it full screen;
 * there the same panel floats over the map, so choosing a pin shows that point's options at once.
 */
export function MapHero() {
  const { t, l, lang, pointId, setPointId, add, stock } = useStore();
  const [region, setRegion] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const shown = points.filter((p) => !region || p.region === region);
  const point = pointId ? pointById(pointId) : undefined;
  const items = point ? productsForPoint(point.id) : [];

  const body = point ? (
    <>
      <div className="mp-head">
        <div className={`point-ico ${point.kind}`}><Icon name={point.kind === "locker" ? "locker" : "store"} size={22} /></div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <span className={`mp-type ${point.kind}`}>{point.kind === "locker" ? t("locker") : t("kiosk")}</span>
          <h2>{l(point.name)}</h2>
        </div>
        <button className="icon-btn" onClick={() => setPointId(null)} aria-label={t("all_points")}><Icon name="back" size={16} /></button>
      </div>
      <div className="mp-facts">
        <span className="meta"><Icon name="pin" size={14} />{l(point.address)}</span>
        <span className="meta"><Icon name="clock" size={14} />{t("open_hours")}: {point.hours}</span>
      </div>
      <div className="mp-sub">{t("here_available", { n: items.length })}</div>
      <div className="mp-list">
        {items.map((p) => {
          const r = readiness(p);
          const vs = variantsOf(p);
          const one = vs.length === 1 ? vs[0] : null; // single way to buy → add right here
          const w = compositions[p.id]?.weightG;
          return (
            <div className="mp-item" key={p.id}>
              <Link href={productHref(p.id)} className="mp-photo">
                <img src={photoUrl(p.photo, 120, 120)} srcSet={`${photoUrl(p.photo, 240, 240)} 2x`} alt={l(p.name)} loading="lazy" width={60} height={60} />
              </Link>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Link href={productHref(p.id)}><b>{l(p.name)}</b></Link>
                <span className="meta"><Icon name="clock" size={13} />{t(`ready_${r.key}`, { t: r.time })}{w ? <> · <Icon name="scale" size={13} />{fmtWeight(w, lang)}</> : null}</span>
                <span className="mp-price">{formatPrice(p.price, lang)}{unitOf(p, "portion") && <span className="meta"> · {t("v_portion")} {formatPrice(unitOf(p, "portion")!.price, lang)}</span>}</span>
                <span className="mp-stock">
                  {vs.map((v) => <StockNote key={v} p={p} v={v} labelled={vs.length > 1} />)}
                </span>
              </div>
              {one ? (
                <button
                  className={`add ${added === p.id ? "done" : ""}`}
                  disabled={unitsLeft(stock, point.id, p, one) <= 0}
                  aria-label={`${t("add")}: ${l(p.name)}`}
                  onClick={() => { add(cartKey(p.id, one), one === "kg" ? 5 : 1); setAdded(p.id); setTimeout(() => setAdded(null), 1100); }}
                >
                  <Icon name={added === p.id ? "check" : "plus"} size={18} />
                </button>
              ) : (
                <Link href={productHref(p.id)} className="add" aria-label={`${t("how_buy")}: ${l(p.name)}`}><Icon name="arrow" size={18} /></Link>
              )}
            </div>
          );
        })}
      </div>
      <Link href="/catalog/" className="btn block">{t("open_catalog")} <Icon name="arrow" size={18} /></Link>
    </>
  ) : (
    <>
      <div className="chips mp-chips">
        <button className={`chip ${!region ? "on" : ""}`} onClick={() => setRegion(null)}>{t("all")} · {points.length}</button>
        {regions.map((r) => (
          <button key={r.id} className={`chip ${region === r.id ? "on" : ""}`} onClick={() => setRegion(r.id)}>{l(r.name)}</button>
        ))}
      </div>
      <div className="mp-points">
        {shown.map((p) => (
          <button key={p.id} className="mp-point" onClick={() => setPointId(p.id)}>
            <span className={`point-ico ${p.kind}`}><Icon name={p.kind === "locker" ? "locker" : "store"} size={18} /></span>
            <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
              <b>{l(p.name)}</b>
              <span className="meta">{l(p.address)} · {p.hours}</span>
            </span>
            <Icon name="arrow" size={16} />
          </button>
        ))}
      </div>
    </>
  );

  return (
    <div className="map-hero">
      <PointsMap visibleIds={shown.map((p) => p.id)} showBar={false} className="hero-map" overlay={<div className="map-panel">{body}</div>} />
      <aside className="map-panel" aria-live="polite">{body}</aside>
    </div>
  );
}
