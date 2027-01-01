"use client";

// Small building blocks used by every screen.
import { useEffect, useState, type ReactNode } from "react";
import { photoUrl, type Product } from "@/lib/data";
import { cartKey } from "@/lib/sale";
import { useStore } from "@/lib/store";
import { useApp, useProducts } from "./state";

export const photosOf = (p: Product) => (p.photos?.length ? p.photos : [p.photo]);

/** A product photo filling its box. `n` = which photo, `last` = the last one (often the whole cake), `tall` = upright,
 *  `first` = on screen straight away, so it loads before the others. Big photos show a light preview until they arrive. */
export function Pic({ p, size = 400, n = 0, last, tall, first, alt = "" }: { p: Product; size?: number; n?: number; last?: boolean; tall?: boolean; first?: boolean; alt?: string }) {
  const [bad, setBad] = useState(false);
  const all = photosOf(p), photo = all[last ? all.length - 1 : n] ?? p.photo;
  // Upright: a 40-pixel blur. Product page: the photo from the list, which the phone usually has already. Uploads have one size only.
  const preview = size < 700 || bad || /^(ph_|http)/.test(photo) ? "" : tall ? `${photoUrl(photo, 40, 48)}&blur=30` : photoUrl(photo, 400, 360);
  return (
    <span className={`ca-pic ${tall ? "tall" : ""}`} style={preview ? { backgroundImage: `url("${preview}")` } : undefined}>
      {bad ? <i>{p.emoji}</i> : <img src={photoUrl(photo, size, Math.round(size * (tall ? 1.2 : 0.9)))} alt={alt} loading={first ? "eager" : "lazy"} fetchPriority={first ? "high" : undefined} decoding="async" onError={() => setBad(true)} />}
    </span>
  );
}

/** "+" on a photo: one tap puts the usual choice (a slice if there is one) into the cart. Shows how many are in it. */
export function AddButton({ p }: { p: Product }) {
  const { add, cart, showToast } = useStore();
  const { tx } = useApp();
  const { info, left } = useProducts();
  const i = info(p), v = i.v;
  if (i.gone || !v) return null;
  const key = cartKey(p.id, v), n = cart[key] ?? 0, step = v === "kg" ? 3 : 1;
  return <button className={`ca-add ${n ? "on" : ""}`} disabled={left(p, v) - n < step || n + step > 99} aria-label={`${tx("add")}: ${i.name}, ${tx(v)}`} onClick={() => { add(key, step); showToast(tx("added")); }}>{n && v !== "kg" ? n : n ? "✓" : "+"}</button>;
}

/** A product in a two-column list. */
export function Card({ p }: { p: Product }) {
  const { tx, go } = useApp();
  const { info } = useProducts();
  const i = info(p);
  return (
    <div className="ca-card">
      <button className="open" onClick={() => go({ s: "product", id: p.id, v: i.v })}><Pic p={p} /><b className="name">{i.name}</b><span className={i.ready ? "now" : "later"}>{i.ready && i.v && i.v !== "whole" ? `${tx("ready")} · ${tx(i.v)}` : i.when}</span><b className="price">{i.price}</b></button>
      <Heart id={p.id} name={i.name} /><AddButton p={p} />
    </div>
  );
}

const PATHS = {
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z", catalog: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z", cart: "M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0",
  orders: "M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4zM10 10h4M10 14h4", profile: "M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c0-4 3.5-5.500 7.5-5.500s7.5 1.500 7.5 5.500z",
  pin: "M12 21s-7-6.200-7-11.500a7 7 0 0 1 14 0C19 14.800 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z", down: "M6 9l6 6 6-6", right: "M9 6l6 6-6 6", back: "M15 5l-7 7 7 7",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5", heart: "M12 20S4 15 4 9.200A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8 2.200C20 15 12 20 12 20z",
  route: "M21 3L3 10.500l7 3.500 3.500 7z",
  star: "M12 3.600l2.600 5.300 5.800.8-4.200 4.100 1 5.800L12 16.900l-5.200 2.700 1-5.800-4.200-4.100 5.800-.8z", qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 20h2",
};
export type IcoName = keyof typeof PATHS;
export const Ico = ({ n, size = 24, fill = "none", w = 2 }: { n: IcoName; size?: number; fill?: string; w?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[n]} /></svg>
);

export function Heart({ id, name }: { id: string; name: string }) {
  const { on, favs, toggleFav, tx } = useApp();
  if (!on("favourites")) return null;
  const liked = favs.includes(id);
  return <button className="ca-heart" aria-pressed={liked} aria-label={`${tx("fav")}: ${name}`} onClick={() => toggleFav(id)}><Ico n="heart" fill={liked ? "currentColor" : "none"} /></button>;
}

export const Stepper = ({ value, label, less, more, max }: { value: number; label: string; less: () => void; more: () => void; max: number }) => (
  <div className="ca-step"><button onClick={less} aria-label="−1">−</button><b aria-live="polite">{label}</b><button onClick={more} disabled={value >= max} aria-label="+1">+</button></div>
);

export const Title = ({ children }: { children: ReactNode }) => <h1 className="ca-h1">{children}</h1>;
