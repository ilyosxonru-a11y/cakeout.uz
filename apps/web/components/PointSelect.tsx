"use client";

import Link from "next/link";
import { points, regions } from "@/lib/data";
import { useStore } from "@/lib/store";

export function PointSelect() {
  const { t, l, pointId, setPointId } = useStore();
  return (
    <div className="point-select">
      <span>📍</span>
      <select value={pointId ?? ""} onChange={(e) => setPointId(e.target.value || null)} aria-label={t("pickup_point")}>
        <option value="">{t("all_points")}</option>
        {regions.map((r) => (
          <optgroup key={r.id} label={l(r.name)}>
            {points.filter((p) => p.region === r.id).map((p) => (
              <option key={p.id} value={p.id}>{l(p.name)}</option>
            ))}
          </optgroup>
        ))}
      </select>
      <Link href="/points/" className="btn ghost small">🗺️</Link>
    </div>
  );
}
