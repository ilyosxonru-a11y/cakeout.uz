"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { Map as LMap, Marker } from "leaflet";
import { pointById, points, type PickupPoint } from "@/lib/data";
import { useStore } from "@/lib/store";
import { Icon, iconPaths } from "./Icon";

type Leaflet = typeof import("leaflet");

const COLORS = { locker: "#c8385a", kiosk: "#4f7f5c" } as const;

function pinHtml(p: PickupPoint, on: boolean) {
  const c = COLORS[p.kind];
  const glyph = p.kind === "locker" ? iconPaths.locker : iconPaths.store;
  return `<div class="pin${on ? " on" : ""}">
    <svg class="drop" viewBox="0 0 44 56" width="44" height="56"><path d="M22 54S40 34.5 40 21a18 18 0 0 0-36 0c0 13.5 18 33 18 33Z" fill="${on ? "#2b1d16" : c}" stroke="#fff" stroke-width="2.5"/></svg>
    <span class="glyph"><svg viewBox="0 0 24 24" fill="none" stroke="${on ? "#2b1d16" : c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${glyph}</svg></span>
  </div>`;
}

/**
 * Pickup map. Click anywhere on it (or a pin) to open it full screen; Esc or ✕ closes.
 * Tiles: OpenStreetMap, colour-softened in CSS, for the demo (swap for Yandex/Mapbox in Phase 1).
 */
export function PointsMap({ visibleIds }: { visibleIds: string[] }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const L = useRef<Leaflet | null>(null);
  const markers = useRef(new Map<string, Marker>());
  const [ready, setReady] = useState(false);
  const [full, setFull] = useState(false);
  const fullRef = useRef(false);
  fullRef.current = full;

  const store = useStore();
  const { t, l, lang, pointId, setPointId } = store;
  const storeRef = useRef(store);
  storeRef.current = store;

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    let ro: ResizeObserver | undefined;
    import("leaflet").then((leaflet) => {
      if (cancelled || !el.current || map.current) return;
      L.current = leaflet;
      const m = leaflet.map(el.current, { zoomControl: true, scrollWheelZoom: false, attributionControl: true }).setView([41.0, 66.5], 6);
      leaflet.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(m);
      m.on("click", () => { if (!fullRef.current) setFull(true); });
      map.current = m;
      ro = new ResizeObserver(() => m.invalidateSize());
      ro.observe(el.current);
      setReady(true);
    });
    return () => {
      cancelled = true;
      ro?.disconnect();
      map.current?.remove();
      map.current = null;
      markers.current.clear();
    };
  }, []);

  // (Re)build markers when the visible set or language changes.
  useEffect(() => {
    const m = map.current, leaflet = L.current;
    if (!ready || !m || !leaflet) return;
    markers.current.forEach((mk) => mk.remove());
    markers.current.clear();
    const shown = points.filter((p) => visibleIds.includes(p.id));
    for (const p of shown) {
      const mk = leaflet
        .marker([p.lat, p.lng], {
          icon: leaflet.divIcon({ className: "", html: pinHtml(p, p.id === storeRef.current.pointId), iconSize: [44, 56], iconAnchor: [22, 54], popupAnchor: [0, -52] }),
          riseOnHover: true,
          title: l(p.name),
        })
        .bindPopup(() => popupNode(p), { closeButton: false, offset: [0, 0] })
        .on("click", () => {
          if (!fullRef.current) setFull(true);
        })
        .addTo(m);
      markers.current.set(p.id, mk);
    }
    const sel = shown.find((p) => p.id === storeRef.current.pointId);
    if (sel) m.setView([sel.lat, sel.lng], 14);
    else if (shown.length) m.fitBounds(leaflet.latLngBounds(shown.map((p) => [p.lat, p.lng])), { padding: [60, 60], maxZoom: 12 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, visibleIds.join(","), lang]);

  // Selection: restyle pins in place (keeps an open popup open) and glide to the point.
  useEffect(() => {
    const m = map.current, leaflet = L.current;
    if (!ready || !m || !leaflet) return;
    markers.current.forEach((mk, id) => {
      const p = pointById(id)!;
      mk.setIcon(leaflet.divIcon({ className: "", html: pinHtml(p, id === pointId), iconSize: [44, 56], iconAnchor: [22, 54], popupAnchor: [0, -52] }));
      if (id === pointId) mk.setZIndexOffset(1000); else mk.setZIndexOffset(0);
    });
    const sel = pointId ? pointById(pointId) : undefined;
    if (sel && markers.current.has(sel.id)) m.flyTo([sel.lat, sel.lng], Math.max(m.getZoom(), 14), { duration: 0.6 });
  }, [ready, pointId]);

  // Full screen: lock page scroll, enable wheel zoom, close on Esc.
  useEffect(() => {
    const m = map.current;
    if (full) m?.scrollWheelZoom.enable(); else m?.scrollWheelZoom.disable();
    document.body.style.overflow = full ? "hidden" : "";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFull(false);
    if (full) window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [full]);

  function popupNode(p: PickupPoint) {
    const s = storeRef.current;
    const box = document.createElement("div");
    box.className = "pop";
    const on = s.pointId === p.id;
    box.innerHTML = `<div class="pop-type" style="color:${COLORS[p.kind]}">${p.kind === "locker" ? s.t("locker") : s.t("kiosk")}</div>
      <b></b><span class="addr"></span><span>${s.t("open_hours")}: ${p.hours}</span>`;
    box.querySelector("b")!.textContent = s.l(p.name);
    box.querySelector(".addr")!.textContent = s.l(p.address);
    const btn = document.createElement("button");
    btn.className = on ? "on" : "";
    btn.textContent = on ? `✓ ${s.t("selected")}` : s.t("select");
    btn.onclick = (e) => {
      e.stopPropagation();
      s.setPointId(p.id);
      btn.className = "on";
      btn.textContent = `✓ ${s.t("selected")}`;
    };
    box.appendChild(btn);
    return box;
  }

  const selected = pointId ? pointById(pointId) : undefined;

  return (
    <div className={`map-shell${full ? " full" : ""}`} role={full ? "dialog" : undefined} aria-modal={full || undefined} aria-label={t("nav_points")}>
      <div ref={el} className="map" />
      <div className="map-legend" aria-hidden>
        <span><i style={{ background: COLORS.locker }} />{t("locker")}</span>
        <span><i style={{ background: COLORS.kiosk }} />{t("kiosk")}</span>
      </div>
      <div className="map-tools">
        {full ? (
          <button className="btn dark" onClick={() => setFull(false)}><Icon name="close" size={18} /> {t("map_close")}</button>
        ) : (
          <button className="btn ghost" onClick={() => setFull(true)}><Icon name="expand" size={18} /> {t("map_expand")}</button>
        )}
      </div>
      {!full && <div className="map-hint"><Icon name="expand" size={14} /> {t("map_hint")}</div>}
      {full && selected && (
        <div className="map-hint" style={{ pointerEvents: "auto", background: "#fff", color: "var(--ink)", boxShadow: "var(--shadow-lg)", padding: "10px 10px 10px 16px", gap: 12 }}>
          <Icon name="pin" size={16} style={{ color: "var(--rasp)" }} />
          <b>{l(selected.name)}</b>
          <Link href="/catalog/" className="btn small" onClick={() => setFull(false)}>{t("nav_catalog")} <Icon name="arrow" size={16} /></Link>
        </div>
      )}
    </div>
  );
}
