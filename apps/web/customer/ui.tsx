"use client";

// Small building blocks used by every screen.
import { useEffect, useState, type ReactNode } from "react";
import { photoUrl, type Product } from "@/lib/data";
import { useApp } from "./state";
import cheesecake from "./art/cheesecake.svg";
import cookies from "./art/cookies.svg";
import eclairs from "./art/eclairs.svg";
import halva from "./art/halva.svg";
import medovik from "./art/medovik.svg";
import napoleon from "./art/napoleon.svg";
import pashmak from "./art/pashmak.svg";
import redvelvet from "./art/redvelvet.svg";
import tiramisu from "./art/tiramisu.svg";

// Drawings exist for the sample catalog only; real bakers' products always show their own photos.
const ART: Record<string, [{ src: string }, string]> = {
  "red-velvet": [redvelvet, "#ffc2cf"], tiramisu: [tiramisu, "#f0cfae"], cheesecake: [cheesecake, "#ffe08f"], eclairs: [eclairs, "#cfe3f2"], "choco-cookie": [cookies, "#f7c9a0"],
  "oat-cookie": [cookies, "#ead9b8"], halva: [halva, "#d3e3b4"], napoleon: [napoleon, "#ffd983"], medovik: [medovik, "#ffbf73"], "honey-cake-smk": [medovik, "#ffd1a3"], pashmak: [pashmak, "#e6d5f0"],
};

/** A product picture filling its box: the sample's drawing on its colour, or the baker's photo. `shelf` leaves the background out. */
export function Pic({ p, size = 400, shelf, alt = "" }: { p: Product; size?: number; shelf?: boolean; alt?: string }) {
  const { on } = useApp();
  const [bad, setBad] = useState(false);
  const art = on("drawings") ? ART[p.id] : undefined;
  if (art) return <span className="ca-pic art" style={shelf ? undefined : { background: art[1] }}><img src={art[0].src} alt={alt} /></span>;
  return (
    <span className="ca-pic photo" style={{ background: `hsl(${p.hue} 60% 88%)` }}>
      {!bad && <img src={photoUrl(p.photo, size, Math.round(size * 0.84))} alt={alt} loading="lazy" decoding="async" onError={() => setBad(true)} />}
    </span>
  );
}

const PATHS = {
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z", catalog: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z", cart: "M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0",
  orders: "M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4zM10 10h4M10 14h4", profile: "M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c0-4 3.5-5.500 7.5-5.500s7.5 1.500 7.5 5.500z",
  pin: "M12 21s-7-6.200-7-11.500a7 7 0 0 1 14 0C19 14.800 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z", down: "M6 9l6 6 6-6", right: "M9 6l6 6-6 6", back: "M15 5l-7 7 7 7",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5", heart: "M12 20S4 15 4 9.200A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8 2.200C20 15 12 20 12 20z",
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
