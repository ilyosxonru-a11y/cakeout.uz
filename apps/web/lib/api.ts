// Client for the CakeOut API (apps/api). When NEXT_PUBLIC_API_URL is empty at build time the site
// runs in demo mode on the bundled sample data, exactly as before the backend existed.
import { compositions, type Composition } from "./composition";
import { catalogInfo, points, products, regions, suppliers, type L10n } from "./data";
import { bags, freshUntil, sales, type StockMap, type Variant } from "./sale";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");
export const apiEnabled = API_URL !== "";

const TOKEN_KEY = "co.token";
export const getToken = () => (typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY));
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export class ApiError extends Error {
  /** `data` = the rest of the server's answer, e.g. which days are still free. */
  constructor(public status: number, public code: string, public data: Record<string, unknown> = {}) {
    super(code);
  }
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  const token = getToken();
  const res = await fetch(API_URL + path, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...(opts.headers ?? {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `http_${res.status}`, data);
  return data as T;
}

// ── Shapes returned by the API ──
export type Role = "customer" | "provider" | "admin";
export type ApiUser = { tg_id: number; first_name: string; last_name: string | null; username: string | null; photo_url: string | null; role: Role };
export type ApiSupplier = {
  id: string; name: string; status: "pending" | "approved" | "rejected" | "paused"; regions: string[];
  payout: { method: string; holder: string; account?: string; mfo?: string; phone?: string } | null;
  payout_ready: boolean;
};
export type ApiProduct = {
  id: string; supplier_id: string; category: string; name: L10n; description: L10n | null; price: number; weight: string;
  preorder: boolean; photo: string; photos: string[]; composition: Composition | null; stock: number | null; active: boolean;
  review_status?: "pending" | "approved" | "rejected"; review_note?: string | null; supplier?: string;
  sell_whole?: boolean | number; sell_portion?: boolean | number; portion_price?: number | null; sell_kg?: boolean | number; kg_price?: number | null; shelf_hours?: number; rating?: number | null; ratings?: number;
  /** Whole cakes baked to order per day; null = no limit. */
  daily_limit?: number | null;
};
export type ApiOrder = {
  id: string; status: string; total: number; pay_method: string; point_id: string; pickup_code: string | null; cell: string | null; created_at: string;
  qr: string | null; demo_paid?: number; picked_up_at?: string | null; refunded_amount?: number;
  pickup_state?: "active" | "used" | "expired" | null; pickup_expires_at?: string | null; hold_expires_at?: string | null;
  pay?: { demo: boolean; payUrl: string }; // only while awaiting payment: where to pay (the server decides demo or real)
  pickup_date?: string | null; rating?: number | null;
  /** The fridge doors with this order. Without a product: one door for the whole order. */
  doors?: { label: string; status: "held" | "opened" | "collected"; product_id: string | null; variant: Variant | null; qty: number | null }[];
  items: { product_id: string; variant: Variant; qty: number; refunded_qty?: number; price: number; unit_weight_g: number | null; name: L10n; from_door?: number }[]; // from_door: it already stood in the fridge
};
export type ApiProviderLine = { id: string; status: string; created_at: string; pickup_date?: string | null; point_id: string; product_id: string; variant: Variant; qty: number; refunded_qty?: number; price: number; unit_weight_g: number | null; name: L10n; supplier_status: string };

type Catalog = {
  regions: { id: string; name: L10n }[];
  points: { id: string; region_id: string; kind: "locker" | "kiosk"; name: L10n; address: L10n; lat: number; lng: number; hours: string; cells?: number; is_demo?: number }[];
  suppliers: { id: string; name: string; regions: string[]; cutoff_hour: number; rating: number; orders_count: number; closed?: boolean | number; days_off?: number[] }[];
  products: ApiProduct[];
};

/**
 * Load the live catalog and swap it into the shared arrays the components already read from
 * (lib/data). The caller bumps a store version so React re-renders.
 */
/** Light runtime check of the catalog response, so a broken or unexpected reply shows an error instead of a half-empty site. */
export function validCatalog(c: unknown): c is Catalog {
  const o = c as Partial<Catalog> | null;
  const arr = (v: unknown) => Array.isArray(v);
  const str = (v: unknown) => typeof v === "string" && v.length > 0;
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  return !!o && arr(o.regions) && arr(o.points) && arr(o.suppliers) && arr(o.products)
    && o.points!.every((p) => str(p.id) && str(p.region_id) && num(p.lat) && num(p.lng) && !!p.name?.uz)
    && o.suppliers!.every((s) => str(s.id) && str(s.name) && arr(s.regions))
    && o.products!.every((p) => str(p.id) && str(p.supplier_id) && Number.isInteger(p.price) && p.price > 0 && !!p.name?.uz);
}

export async function loadCatalog(): Promise<boolean> {
  const c = await api<Catalog>("/catalog");
  if (!validCatalog(c)) throw new ApiError(502, "bad_catalog_response");
  const hueOf = (id: string) => [...id].reduce((a, ch) => (a + ch.charCodeAt(0)) % 360, 0);
  catalogInfo.samples = c.points.some((p) => !!p.is_demo);
  regions.splice(0, regions.length, ...c.regions);
  points.splice(0, points.length, ...c.points.map((p) => ({ id: p.id, region: p.region_id, kind: p.kind, name: p.name, address: p.address, lat: p.lat, lng: p.lng, hours: p.hours, cells: p.cells })));
  suppliers.splice(0, suppliers.length, ...c.suppliers.map((s) => ({ id: s.id, name: s.name, regions: s.regions, rating: s.rating, orders: s.orders_count, cutoffHour: s.cutoff_hour, closed: !!s.closed, daysOff: s.days_off ?? [] })));
  products.splice(0, products.length, ...c.products.map((p) => ({
    id: p.id, photo: p.photos?.[0] ?? p.photo, photos: p.photos, supplier: p.supplier_id, category: p.category, name: p.name,
    description: p.description ?? { uz: "", ru: "", en: "" }, price: p.price, weight: p.weight, preorder: p.preorder, emoji: "", hue: hueOf(p.id), rating: p.rating, ratings: p.ratings,
  })));
  for (const p of c.products) {
    if (p.composition) compositions[p.id] = p.composition;
    sales[p.id] = { whole: !!p.sell_whole, portion: !!p.sell_portion, portionPrice: p.portion_price ?? null, kg: !!p.sell_kg, kgPrice: p.kg_price ?? null };
  }
  return true;
}

/** What's left in every fridge right now. */
export async function loadStock(): Promise<StockMap> {
  const rows = await api<{ point_id: string; product_id: string; variant: Variant; qty: number; best_before: string | null; doors?: number; pack?: number | null }[]>("/stock");
  if (!Array.isArray(rows) || !rows.every((r) => typeof r.point_id === "string" && typeof r.product_id === "string" && Number.isInteger(r.qty))) throw new ApiError(502, "bad_stock_response");
  const out: StockMap = {};
  for (const kept of [freshUntil, bags]) for (const k of Object.keys(kept)) delete kept[k];
  for (const r of rows) {
    out[r.point_id] ??= {};
    out[r.point_id][`${r.product_id}|${r.variant}`] = r.qty;
    if (r.variant === "whole" && r.doors) out[r.point_id][`${r.product_id}|now`] = r.doors; // one whole cake per door
    if (r.pack) bags[`${r.point_id}|${r.product_id}`] = Math.max(1, Math.round(r.pack / 100));
    if (r.best_before) for (const v of r.variant === "whole" ? ["whole", "now"] : [r.variant]) freshUntil[`${r.point_id}|${r.product_id}|${v}`] = r.best_before;
  }
  return out;
}

/** Resize a picked photo on the device (max 1400 px, JPEG) so uploads stay small and fast. */
export async function resizeImage(file: File, max = 1400, quality = 0.82): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("resize"))), "image/jpeg", quality));
}

/** Upload one product photo; returns its ref ("ph_…"). */
export async function uploadPhoto(file: File): Promise<string> {
  const blob = await resizeImage(file);
  const res = await fetch(API_URL + "/provider/photos", { method: "POST", headers: { "content-type": "image/jpeg", authorization: `Bearer ${getToken()}` }, body: blob });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? "upload_failed");
  return (data as { ref: string }).ref;
}
