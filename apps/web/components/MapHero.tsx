"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { formatPrice, photoUrl, pointById, points, productsForPoint, readiness, regions, suppliers } from "@/lib/data";
import { useStore } from "@/lib/store";
import { Icon } from "./Icon";

const PointsMap = dynamic(() => import("./PointsMap").then((m) => m.PointsMap), {
  ssr: false,
  loading: () => <div className="map-shell hero-map" />,
});

/** First screen of the home page: the pickup map with a panel that shows the chosen point's options. */
export function MapHero() {
  const { t, l, lang, pointId, setPointId, add } = useStore();
  const [region, setRegion] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const shown = points.filter((p) => !region || p.region === region);
  const point = pointId ? pointById(pointId) : undefined;
  const items = point ? productsForPoint(point.id) : [];
  const rating = (suppliers.reduce((a, s) => a + s.rating, 0) / suppliers.length).toFixed(1);
  const panel = useRef<HTMLElement>(null);
  const first = useRef(true);

  // On phones the panel sits under the map: bring the chosen point's options into view.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (pointId && window.innerWidth < 900) panel.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [pointId]);

  return (
    <div className="map-hero">
      <PointsMap visibleIds={shown.map((p) => p.id)} showBar={false} className="hero-map" />

      <aside className="map-panel" aria-live="polite" ref={panel} style={{ scrollMarginTop: 80 }}>
        {point ? (
          <>
            <div className="mp-head">
              <div className={`point-ico ${point.kind}`}><Icon name={point.kind === "locker" ? "locker" : "store"} size={22} /></div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <span className={`mp-type ${point.kind}`}>{point.kind === "locker" ? t("locker") : t("kiosk")}</span>
                <h2>{l(point.name)}</h2>
              </div>
              <button className="icon-btn" onClick={() => setPointId(null)} aria-label={t("map_close")}><Icon name="close" size={16} /></button>
            </div>
            <div className="mp-facts">
              <span className="meta"><Icon name="pin" size={14} />{l(point.address)}</span>
              <span className="meta"><Icon name="clock" size={14} />{t("open_hours")}: {point.hours}</span>
            </div>
            <div className="mp-sub">{t("here_available", { n: items.length })}</div>
            <div className="mp-list">
              {items.map((p) => {
                const r = readiness(p);
                return (
                  <div className="mp-item" key={p.id}>
                    <Link href={`/product/${p.id}/`} className="mp-photo">
                      <img src={photoUrl(p.photo, 120, 120)} srcSet={`${photoUrl(p.photo, 240, 240)} 2x`} alt={l(p.name)} loading="lazy" width={60} height={60} />
                    </Link>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <Link href={`/product/${p.id}/`}><b>{l(p.name)}</b></Link>
                      <span className="meta"><Icon name="clock" size={13} />{t(`ready_${r.key}`, { t: r.time })}</span>
                      <span className="mp-price">{formatPrice(p.price, lang)}</span>
                    </div>
                    <button
                      className={`add ${added === p.id ? "done" : ""}`}
                      aria-label={`${t("add")}: ${l(p.name)}`}
                      onClick={() => { add(p.id); setAdded(p.id); setTimeout(() => setAdded(null), 1100); }}
                    >
                      <Icon name={added === p.id ? "check" : "plus"} size={18} />
                    </button>
                  </div>
                );
              })}
            </div>
            <Link href="/catalog/" className="btn block">{t("open_catalog")} <Icon name="arrow" size={18} /></Link>
          </>
        ) : (
          <>
            <div className="eyebrow">{t("hero_eyebrow")}</div>
            <h1 className="mp-title">{t("hero_title")}</h1>
            <p className="muted">{t("map_hint")}</p>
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
                    <span className="meta">{p.hours}</span>
                  </span>
                  <Icon name="arrow" size={16} />
                </button>
              ))}
            </div>
            <div className="stats mp-stats">
              <div className="stat"><b>{suppliers.length}+</b><span>{t("stat_bakers")}</span></div>
              <div className="stat"><b>{points.length}</b><span>{t("stat_points")}</span></div>
              <div className="stat"><b>{rating}</b><span>{t("stat_rating")}</span></div>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
