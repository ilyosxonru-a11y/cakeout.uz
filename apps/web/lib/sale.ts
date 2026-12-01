// How products are sold (whole / ready-cut portion / by weight), stock left in each fridge,
// and the cart keys that carry the variant. Mirrors apps/api/src/sales.ts.
import { compositions } from "./composition";
import { points, products, type Lang, type Product } from "./data";

export type Variant = "whole" | "portion" | "kg";
export const VARIANTS: Variant[] = ["whole", "portion", "kg"];
export type Sale = { whole: boolean; portion: boolean; portionPrice: number | null; kg: boolean; kgPrice: number | null };

/** Demo sale options (same as the API's demo data); the live catalog overwrites these. */
export const sales: Record<string, Sale> = {
  napoleon: { whole: true, portion: true, portionPrice: 18000, kg: false, kgPrice: null },
  medovik: { whole: true, portion: true, portionPrice: 19000, kg: false, kgPrice: null },
  "red-velvet": { whole: true, portion: true, portionPrice: 20000, kg: false, kgPrice: null },
  "honey-cake-smk": { whole: true, portion: true, portionPrice: 15000, kg: false, kgPrice: null },
  "choco-cookie": { whole: true, portion: false, portionPrice: null, kg: true, kgPrice: 125000 },
  "oat-cookie": { whole: true, portion: false, portionPrice: null, kg: true, kgPrice: 109000 },
  pashmak: { whole: true, portion: false, portionPrice: null, kg: true, kgPrice: 93000 },
  halva: { whole: true, portion: false, portionPrice: null, kg: true, kgPrice: 104000 },
};
const WHOLE_ONLY: Sale = { whole: true, portion: false, portionPrice: null, kg: false, kgPrice: null };
export const saleOf = (id: string) => sales[id] ?? WHOLE_ONLY;

/** Price and weight of ONE unit: a whole item, one portion, or 100 g (kg is sold in 100 g steps). */
export function unitOf(p: Product, v: Variant): { price: number; weightG: number | null } | null {
  const s = saleOf(p.id);
  const c = compositions[p.id];
  if (v === "whole") return s.whole ? { price: p.price, weightG: c?.weightG ?? null } : null;
  if (v === "portion") return s.portion && s.portionPrice && c && c.portions > 1 ? { price: s.portionPrice, weightG: Math.round(c.weightG / c.portions) } : null;
  return s.kg && s.kgPrice ? { price: Math.round(s.kgPrice / 10), weightG: 100 } : null;
}
export const variantsOf = (p: Product) => VARIANTS.filter((v) => unitOf(p, v));

/** Made-to-order whole cakes are baked for you; everything else must already be in the fridge. */
export const needsStock = (p: Product, v: Variant) => !(p.preorder && v === "whole");

// ── Cart keys: "napoleon" (whole, also old carts), "napoleon|portion", "halva|kg" (qty = 100 g units) ──
export const cartKey = (id: string, v: Variant) => (v === "whole" ? id : `${id}|${v}`);
export function parseKey(k: string): { id: string; variant: Variant } {
  const [id, v] = k.split("|");
  return { id, variant: (VARIANTS as string[]).includes(v) ? (v as Variant) : "whole" };
}

// ── Fridge stock: pointId → "productId|variant" → qty (pieces; grams for kg) ──
export type StockMap = Record<string, Record<string, number>>;
/** Best-before of each fridge load: "pointId|productId|variant" → UTC "YYYY-MM-DD HH:MM:SS" (live mode only). */
export const freshUntil: Record<string, string> = {};
export const stockKey = (id: string, v: Variant) => `${id}|${v}`;

/** Demo mode: a stable made-up stock so the fridge view looks real without a server. */
export function demoStock(): StockMap {
  const out: StockMap = {};
  const seed = (s: string) => [...s].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
  for (const pt of points) {
    const m: Record<string, number> = {};
    out[pt.id] = m;
    for (const p of products) {
      const n = seed(pt.id + p.id);
      if (!p.preorder) m[stockKey(p.id, "whole")] = 2 + (n % 3);
      if (unitOf(p, "portion")) m[stockKey(p.id, "portion")] = 6 + (n % 7);
      if (unitOf(p, "kg")) m[stockKey(p.id, "kg")] = 3000;
    }
  }
  return out;
}

/** Units the customer can still add (pieces, or 100 g steps for kg); Infinity when made to order. */
export function unitsLeft(stock: StockMap, pointId: string | null, p: Product, v: Variant) {
  if (!pointId || !needsStock(p, v)) return Infinity;
  const q = stock[pointId]?.[stockKey(p.id, v)] ?? 0;
  return v === "kg" ? Math.floor(q / 100) : q;
}

// ── Weight ──
const UNIT: Record<Lang, [string, string]> = { uz: ["g", "kg"], cy: ["г", "кг"], ru: ["г", "кг"], en: ["g", "kg"] };
export function fmtWeight(g: number | null | undefined, lang: Lang) {
  if (!g) return "—";
  const [gr, kg] = UNIT[lang];
  return g >= 1000 ? `${(g / 1000).toLocaleString(lang === "en" ? "en" : "ru", { maximumFractionDigits: 2 })} ${kg}` : `${g} ${gr}`;
}
