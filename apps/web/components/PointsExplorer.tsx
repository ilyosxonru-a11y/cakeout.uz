"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { points, regions } from "@/lib/data";
import { useStore } from "@/lib/store";
import { Icon } from "./Icon";

const PointsMap = dynamic(() => import("./PointsMap").then((m) => m.PointsMap), {
  ssr: false,
  loading: () => <div className="map-shell" />,
});

/** Region filter + big interactive map + point list. Used on the home page and /points. */
export function PointsExplorer() {
  const { t, l, pointId, setPointId } = useStore();
  const [region, setRegion] = useState<string | null>(null);
  const shown = points.filter((p) => !region || p.region === region);

  return (
    <>
      <div className="toolbar" style={{ marginTop: 0 }}>
        <div className="chips">
          <button className={`chip ${!region ? "on" : ""}`} onClick={() => setRegion(null)}>{t("all")} · {points.length}</button>
          {regions.map((r) => (
            <button key={r.id} className={`chip ${region === r.id ? "on" : ""}`} onClick={() => setRegion(r.id)}>{l(r.name)}</button>
          ))}
        </div>
      </div>
      <div className="points-layout">
        <PointsMap visibleIds={shown.map((p) => p.id)} />
        <div className="point-list">
          {shown.map((p) => {
            const on = p.id === pointId;
            return (
              <div key={p.id} className={`point ${on ? "on" : ""}`} onClick={() => setPointId(p.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setPointId(p.id)}>
                <div className={`point-ico ${p.kind}`}><Icon name={p.kind === "locker" ? "locker" : "store"} size={22} /></div>
                <div>
                  <b>{l(p.name)}</b>
                  <span className="meta">{l(p.address)}</span>
                  <div className="row">
                    <span className="meta"><Icon name="clock" size={14} />{p.hours}</span>
                    {on ? (
                      <Link href="/catalog/" className="link" onClick={(e) => e.stopPropagation()}>{t("nav_catalog")} <Icon name="arrow" size={15} /></Link>
                    ) : (
                      <span className="meta" style={{ fontWeight: 600, color: "var(--ink-2)" }}>{t("select")}</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
