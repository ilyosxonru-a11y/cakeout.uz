"use client";

// The full-screen map with one pin per fridge, used by the customer and the bakery app.
import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { Map as LMap, Marker } from "leaflet";

/** `pin` is what the pin says (a number, "✓"); `tone` is an extra style name for it. */
export type Spot = { id: string; region: string; lat: number; lng: number; name: string; pin: string; tone?: string };

/** Give the returned ref to an empty box. Shows all fridges of a city, then glides to the one that is chosen. */
export function useFridgeMap(spots: Spot[], sel: string, pick: (id: string) => void) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<LMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const key = JSON.stringify(spots), places = spots.map((s) => `${s.id}${s.lat}${s.lng}`).join();

  useEffect(() => {
    let m: LMap | undefined, gone = false;
    import("leaflet").then((L) => {
      if (gone || !box.current) return;
      m = L.map(box.current, { zoomControl: false }).setView([41.0, 66.5], 6);
      m.attributionControl.setPrefix(false).setPosition("topright");
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>', maxZoom: 19 }).addTo(m);
      setMap(m);
    });
    return () => { gone = true; m?.remove(); };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the contents of `spots`; `pick` only sets state
  useEffect(() => {
    if (!map) return;
    let gone = false;
    import("leaflet").then((L) => {
      if (gone) return;
      for (const mk of markers.current) mk.remove();
      markers.current = spots.map((p) => {
        const pin = document.createElement("span");
        pin.className = `ca-pin ${p.tone ?? ""} ${p.id === sel ? "on" : ""}`;
        pin.append(Object.assign(document.createElement("b"), { textContent: p.pin }));
        const mk = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: "", html: pin, iconSize: [48, 56], iconAnchor: [24, 54] }), title: p.name, alt: p.name, zIndexOffset: p.id === sel ? 1000 : 0 });
        return mk.on("click", () => pick(p.id)).addTo(map);
      });
    });
    return () => { gone = true; };
  }, [map, sel, key]);

  // A new city: show all its fridges. Another fridge in the same city: glide to it. A card covers the bottom, so aim higher.
  const shown = useRef("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `places` stands for the positions in `spots`
  useEffect(() => {
    const p = spots.find((x) => x.id === sel);
    if (!map || !p) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches, place = `${p.region}|${places}`;
    if (shown.current !== place) {
      shown.current = place;
      map.fitBounds(spots.filter((x) => x.region === p.region).map((x) => [x.lat, x.lng] as [number, number]), { paddingTopLeft: [40, 130], paddingBottomRight: [40, 320], maxZoom: 14, animate: false });
    } else {
      const zoom = Math.max(map.getZoom(), 12), at = map.unproject(map.project([p.lat, p.lng], zoom).add([0, 90]), zoom);
      if (calm) map.setView(at, zoom); else map.flyTo(at, zoom, { duration: 0.7 });
    }
  }, [map, sel, places]);
  return box;
}
