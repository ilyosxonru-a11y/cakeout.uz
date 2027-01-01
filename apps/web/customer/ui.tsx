"use client";

// Small building blocks used by every screen. Icons, panels, the map and sign-in are shared with the bakery app: see ../kit.
import { useState } from "react";
import { photoUrl, type Product } from "@/lib/data";
import { Ico } from "@/kit/icons";
import { cartKey } from "@/lib/sale";
import { useStore } from "@/lib/store";
import { kindOf, useApp, useProducts } from "./state";

export { Ico };
export { Stepper, Title } from "@/kit/ui";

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
  const { info, left, first } = useProducts();
  const i = info(p), v = i.v;
  if (i.gone || !v) return null;
  const key = cartKey(p.id, v), n = cart[key] ?? 0, step = first(p, v);
  return <button className={`ca-add ${n ? "on" : ""}`} disabled={left(p, v) - n < step || n + step > 99} aria-label={`${tx("add")}: ${i.name}, ${tx(kindOf(v))}`} onClick={() => { add(key, step); showToast(tx("added")); }}>{n && v !== "kg" ? n : n ? "✓" : "+"}</button>;
}

/** A product in a two-column list. */
export function Card({ p }: { p: Product }) {
  const { tx, go } = useApp();
  const { info } = useProducts();
  const i = info(p);
  return (
    <div className="ca-card">
      <button className="open" onClick={() => go({ s: "product", id: p.id, v: i.v })}><Pic p={p} /><b className="name">{i.name}</b><span className={i.ready ? "now" : "later"}>{i.ready && (i.v === "portion" || i.v === "kg") ? `${tx("ready")} · ${tx(i.v)}` : i.when}</span><b className="price">{i.price}</b></button>
      <Heart id={p.id} name={i.name} /><AddButton p={p} />
    </div>
  );
}

export function Heart({ id, name }: { id: string; name: string }) {
  const { on, favs, toggleFav, tx } = useApp();
  if (!on("favourites")) return null;
  const liked = favs.includes(id);
  return <button className="ca-heart" aria-pressed={liked} aria-label={`${tx("fav")}: ${name}`} onClick={() => toggleFav(id)}><Ico n="heart" fill={liked ? "currentColor" : "none"} /></button>;
}

