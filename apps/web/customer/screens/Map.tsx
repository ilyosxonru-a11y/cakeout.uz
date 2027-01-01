"use client";

// Where the fridges are: a full-screen map, and a card for each fridge with what is inside right now.
import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { Map as LMap, Marker } from "leaflet";
import { points, products, regions, type PickupPoint } from "@/lib/data";
import { needsStock, unitOf, unitsLeft, VARIANTS } from "@/lib/sale";
import { useStore } from "@/lib/store";
import { openLink, useApp } from "../state";
import { Ico, Pic } from "../ui";

/** Directions open in the customer's map app or browser. Yandex Maps is the usual one in Uzbekistan. */
const routeUrl = (p: PickupPoint) => `https://yandex.com/maps/?rtext=~${p.lat},${p.lng}&rtt=auto`;

export function MapScreen() {
  const { l, lang, pointId, setPointId, stock, showToast, catalogStatus, catalogVersion, retryCatalog } = useStore();
  const { tx, go, nav, fridgeId } = useApp();
  const box = useRef<HTMLDivElement>(null), cards = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<LMap | null>(null);
  const markers = useRef(new Map<string, Marker>());
  const [picked, setPicked] = useState(nav.id ?? fridgeId);
  const sel = points.some((p) => p.id === picked) ? picked : fridgeId;
  const region = points.find((p) => p.id === sel)?.region;
  const inside = (id: string) => products.filter((p) => VARIANTS.some((v) => unitOf(p, v) && needsStock(p, v) && unitsLeft(stock, id, p, v) > 0));
  // Same order on the cards as on the region buttons.
  const list = regions.flatMap((r) => points.filter((p) => p.region === r.id));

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

  // Pins: the number is how many kinds are ready in that fridge.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the catalog arrays change in place; catalogVersion marks it
  useEffect(() => {
    if (!map) return;
    let gone = false;
    import("leaflet").then((L) => {
      if (gone) return;
      for (const mk of markers.current.values()) mk.remove();
      markers.current.clear();
      for (const p of points) {
        const pin = document.createElement("span");
        pin.className = `ca-pin ${p.id === sel ? "on" : ""}`;
        pin.append(Object.assign(document.createElement("b"), { textContent: String(inside(p.id).length) }));
        const mk = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: "", html: pin, iconSize: [48, 56], iconAnchor: [24, 54] }), title: l(p.name), alt: l(p.name), zIndexOffset: p.id === sel ? 1000 : 0 });
        mk.on("click", () => setPicked(p.id)).addTo(map);
        markers.current.set(p.id, mk);
      }
    });
    return () => { gone = true; };
  }, [map, sel, stock, lang, catalogVersion]);

  // A new city: show all its fridges. Another fridge in the same city: glide to it. The cards cover the bottom, so aim higher.
  const shownRegion = useRef("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: coordinates arrive with the live catalog
  useEffect(() => {
    const p = points.find((x) => x.id === sel);
    if (!map || !p) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches, place = `${p.region}|${catalogVersion}`;
    if (shownRegion.current !== place) {
      shownRegion.current = place;
      map.fitBounds(points.filter((x) => x.region === p.region).map((x) => [x.lat, x.lng] as [number, number]), { paddingTopLeft: [40, 130], paddingBottomRight: [40, 320], maxZoom: 14, animate: false });
    } else {
      const zoom = Math.max(map.getZoom(), 12), at = map.unproject(map.project([p.lat, p.lng], zoom).add([0, 90]), zoom);
      if (calm) map.setView(at, zoom); else map.flyTo(at, zoom, { duration: 0.7 });
    }
    const row = cards.current, card = row?.querySelector<HTMLElement>(`[data-id="${CSS.escape(sel)}"]`);
    if (row && card) row.scrollTo({ left: card.offsetLeft - (row.clientWidth - card.clientWidth) / 2, behavior: calm ? "auto" : "smooth" });
  }, [map, sel, catalogVersion]);

  // Swiping the cards chooses the fridge in the middle.
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const swiped = () => {
    clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const row = cards.current;
      if (!row) return;
      const mid = row.scrollLeft + row.clientWidth / 2;
      const near = [...row.children].map((c) => c as HTMLElement).sort((a, b) => Math.abs(a.offsetLeft + a.clientWidth / 2 - mid) - Math.abs(b.offsetLeft + b.clientWidth / 2 - mid))[0];
      if (near?.dataset.id) setPicked(near.dataset.id);
    }, 160);
  };
  useEffect(() => () => clearTimeout(settle.current), []);

  return (
    <div className="ca-map">
      <h1 className="ca-sr">{tx("map")}</h1>
      <div ref={box} className="tiles" />
      <div className="ca-chips regions">{regions.filter((r) => points.some((p) => p.region === r.id)).map((r) => (
        <button key={r.id} aria-pressed={r.id === region} onClick={() => setPicked(points.find((p) => p.region === r.id)!.id)}>{l(r.name)}</button>
      ))}</div>
      {catalogStatus === "error" && <div className="ca-mapnote"><span>{tx("offline")}</span><button className="ca-small" onClick={retryCatalog}>{tx("retry")}</button></div>}
      <div ref={cards} className="ca-spots" onScroll={swiped}>{list.map((p) => {
        const ready = inside(p.id);
        return (
          <article key={p.id} data-id={p.id} className={`ca-spot ${p.id === sel ? "on" : ""}`}>
            <h2>{l(p.name)}</h2>
            <p>{p.hours} · {l(p.address)}</p>
            <div className="row">
              <span className="pics">{ready.slice(0, 4).map((x) => <Pic key={x.id} p={x} size={120} />)}</span>
              <b className="now">{tx("count", { n: ready.length })}</b>
            </div>
            <div className="acts">
              <button className="ca-btn" onClick={() => { setPointId(p.id); showToast(`${tx("myFridge")}: ${l(p.name)}`); go({ s: "home" }); }}>{tx(p.id === pointId ? "openFridge" : "takeHere")}</button>
              <button className="ca-round" aria-label={`${tx("route")}: ${l(p.name)}`} onClick={() => openLink(routeUrl(p))}><Ico n="route" /></button>
            </div>
          </article>
        );
      })}</div>
    </div>
  );
}
