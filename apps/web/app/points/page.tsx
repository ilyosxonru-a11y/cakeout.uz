"use client";

import { useStore } from "@/lib/store";
import { PointsExplorer } from "@/components/PointsExplorer";
import { CatalogGate } from "@/components/CatalogGate";

export default function Points() {
  const { t } = useStore();
  return (
    <div className="container">
      <div className="page-head" style={{ marginBottom: 20 }}>
        <h1>{t("choose_point")}</h1>
      </div>
      <CatalogGate><PointsExplorer /></CatalogGate>
    </div>
  );
}
