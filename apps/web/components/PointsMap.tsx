"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type { Map as LMap, LayerGroup } from "leaflet";
import { points } from "@/lib/data";
import { useStore } from "@/lib/store";

// OpenStreetMap tiles for the demo; switch to Yandex Maps in Phase 1 if preferred.
export function PointsMap({ visibleIds }: { visibleIds: string[] }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const { l, pointId, setPointId } = useStore();

  useEffect(() => {
    let cancelled = false;
    let ro: ResizeObserver | undefined;
    import("leaflet").then((L) => {
      if (cancelled || !el.current || map.current) return;
      map.current = L.map(el.current).setView([41.0, 66.5], 6);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "© OpenStreetMap",
        maxZoom: 18,
      }).addTo(map.current);
      layer.current = L.layerGroup().addTo(map.current);
      draw(L);
      // Re-measure whenever the container size changes (fixes grey, untiled strips).
      ro = new ResizeObserver(() => map.current?.invalidateSize());
      ro.observe(el.current);
    });
    return () => {
      cancelled = true;
      ro?.disconnect();
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    import("leaflet").then(draw);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointId, visibleIds.join(","), l]);

  function draw(L: typeof import("leaflet")) {
    if (!map.current || !layer.current) return;
    layer.current.clearLayers();
    const shown = points.filter((p) => visibleIds.includes(p.id));
    for (const p of shown) {
      const on = p.id === pointId;
      const icon = L.divIcon({
        className: "",
        html: `<div class="pin ${on ? "on" : ""}">${p.kind === "locker" ? "🧊" : "🏪"}</div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });
      L.marker([p.lat, p.lng], { icon })
        .bindTooltip(l(p.name))
        .on("click", () => setPointId(p.id))
        .addTo(layer.current);
    }
    const sel = shown.find((p) => p.id === pointId);
    if (sel) map.current.setView([sel.lat, sel.lng], 14);
    else if (shown.length) map.current.fitBounds(L.latLngBounds(shown.map((p) => [p.lat, p.lng])), { padding: [40, 40], maxZoom: 12 });
  }

  return <div ref={el} className="map" />;
}
