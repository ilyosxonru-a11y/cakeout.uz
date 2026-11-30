"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { points, regions } from "@/lib/data";
import { useStore } from "@/lib/store";
import Link from "next/link";

const PointsMap = dynamic(() => import("@/components/PointsMap").then((m) => m.PointsMap), {
  ssr: false,
  loading: () => <div className="map" />,
});

export default function Points() {
  const { t, l, pointId, setPointId } = useStore();
  const [region, setRegion] = useState<string | null>(null);
  const shown = points.filter((p) => !region || p.region === region);

  return (
    <div className="container">
      <div className="toolbar">
        <h2 style={{ marginRight: "auto" }}>{t("choose_point")}</h2>
        <div className="chips">
          <button className={`chip ${!region ? "on" : ""}`} onClick={() => setRegion(null)}>{t("all")}</button>
          {regions.map((r) => (
            <button key={r.id} className={`chip ${region === r.id ? "on" : ""}`} onClick={() => setRegion(r.id)}>{l(r.name)}</button>
          ))}
        </div>
      </div>
      <div className="points-layout" style={{ marginTop: 0 }}>
        <PointsMap visibleIds={shown.map((p) => p.id)} />
        <div className="point-list">
          {shown.map((p) => {
            const on = p.id === pointId;
            return (
              <div key={p.id} className={`point ${on ? "on" : ""}`}>
                <div className="row">
                  <strong>{p.kind === "locker" ? "🧊" : "🏪"} {l(p.name)}</strong>
                  <span className="meta">{p.kind === "locker" ? t("locker") : t("kiosk")}</span>
                </div>
                <span className="meta">{l(p.address)} · {p.hours}</span>
                <div className="row" style={{ marginTop: 6 }}>
                  <button className={`btn small ${on ? "" : "ghost"}`} onClick={() => setPointId(p.id)}>
                    {on ? `✓ ${t("selected")}` : t("select")}
                  </button>
                  {on && <Link href="/catalog/" className="link">{t("nav_catalog")} →</Link>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
