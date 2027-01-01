"use client";

// Where the fridges are: a full-screen map, and a card for each fridge with what is inside right now.
import { useEffect, useRef, useState } from "react";
import { useFridgeMap } from "@/kit/map";
import { openLink, routeUrl } from "@/kit/phone";
import { points, products, regions } from "@/lib/data";
import { readyIn } from "@/lib/sale";
import { useStore } from "@/lib/store";
import { useApp } from "../state";
import { Ico, Pic } from "../ui";

export function MapScreen() {
  const { l, pointId, setPointId, stock, showToast, catalogStatus, catalogVersion, retryCatalog } = useStore();
  const { tx, go, nav, fridgeId } = useApp();
  const cards = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState(nav.id ?? fridgeId);
  const sel = points.some((p) => p.id === picked) ? picked : fridgeId;
  const region = points.find((p) => p.id === sel)?.region;
  const inside = (id: string) => products.filter((p) => readyIn(stock, id, p));
  // Same order on the cards as on the region buttons.
  const list = regions.flatMap((r) => points.filter((p) => p.region === r.id));

  // The number on a pin is how many kinds are ready in that fridge.
  const box = useFridgeMap(points.map((p) => ({ id: p.id, region: p.region, lat: p.lat, lng: p.lng, name: l(p.name), pin: String(inside(p.id).length) })), sel, setPicked);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the cards arrive with the live catalog (catalogVersion)
  useEffect(() => {
    const row = cards.current, card = row?.querySelector<HTMLElement>(`[data-id="${CSS.escape(sel)}"]`);
    if (row && card) row.scrollTo({ left: card.offsetLeft - (row.clientWidth - card.clientWidth) / 2, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [sel, catalogVersion]);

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
