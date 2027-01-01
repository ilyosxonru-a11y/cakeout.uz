// What the bakery has to do, worked out from the server's answer. No React and no network here.
import type { L10n } from "@/lib/data";
import type { Variant } from "@/lib/sale";

export type Status = "new" | "accepted" | "ready" | "rejected" | "handed_over";
/** One product of one order. `waiting` = still to be put behind a door (pieces; grams for kg), `due` = the day it must be there by 10:00. */
export type Line = {
  id: string; order_status: string; point_id: string; paid_at: string; picked_up_at: string | null; rating: number | null; due: string; product_id: string; variant: Variant;
  qty: number; refunded_qty: number; price: number; unit_weight_g: number | null; name: L10n; photo: string | null; supplier_status: Status; from_door: number; waiting: number; doors: string | null;
};
export type Fridge = { id: string; region: string; name: L10n; address: L10n; lat: number; lng: number; hours: string; cells: number; free: number; refill: number; refillPhotos: string[] };
/** Something behind a door that isn't part of an order yet, or must come out. */
export type Item = { id: number; point_id: string; product_id: string; variant: Variant; qty: number; status: "loading" | "for_sale" | "take_out" | "removing"; best_before: string | null; order_id: string | null; mine: number; label: string; name: L10n; photo: string | null };
export type Bakery = { id: string; name: string; status: string; photo: string | null; rating: number | null; customers: number; closed: boolean; daysOff: number[]; cutoffHour: number; test: boolean };
export type Home = { today: string; tomorrow: string; bakery: Bakery; open: Line[]; done: Line[]; fridges: Fridge[]; items: Item[] };

export type Order = { id: string; point: string; due: string; status: Status; lines: Line[]; total: number };
/** Lines of the same order together, in the order the server sent them (first due first). */
export function ordersOf(lines: Line[]): Order[] {
  const out = new Map<string, Order>();
  for (const l of lines) {
    const o = out.get(l.id) ?? { id: l.id, point: l.point_id, due: l.due, status: l.supplier_status, lines: [], total: 0 };
    o.lines.push(l);
    o.total += l.price * (l.qty - l.refunded_qty);
    out.set(l.id, o);
  }
  return [...out.values()];
}

/** Doors a waiting line takes: one per whole cake, one for all slices or sweets of a line. */
export const doorsFor = (l: { variant: Variant; units: number }) => (l.variant === "whole" ? l.units : 1);

export type Bake = { key: string; line: Line; n: number; points: string[] };
/** The baking list: accepted orders added up per product, one list per day. Whatever is overdue goes with today. */
export function bakeList(lines: Line[], today: string) {
  const days = new Map<string, Map<string, Bake>>();
  for (const l of lines) {
    if (l.supplier_status !== "accepted") continue;
    const day = l.due < today ? today : l.due, key = `${l.product_id}|${l.variant}`;
    const list = days.get(day) ?? new Map<string, Bake>();
    const b = list.get(key) ?? { key, line: l, n: 0, points: [] };
    b.n += l.waiting;
    if (!b.points.includes(l.point_id)) b.points.push(l.point_id);
    days.set(day, list.set(key, b));
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, list]) => {
    const items = [...list.values()].sort((a, b) => b.n - a.n);
    return { day, items, n: items.reduce((a, b) => a + (b.line.variant === "kg" ? 1 : b.n), 0) };
  });
}

/** Past its best-before (server times are UTC "YYYY-MM-DD HH:MM:SS"). */
export const isPast = (bestBefore: string | null, now = Date.now()) => !!bestBefore && Date.parse(`${bestBefore.replace(" ", "T")}Z`) <= now;
export const mustGo = (i: Item) => i.status === "take_out" || (i.status === "for_sale" && isPast(i.best_before));

export type Trip = { fridge: Fridge; orders: number; sale: number; out: number; n: number; photos: string[] };
/** What each fridge is waiting for: ready orders, sold-out sale items, and things that must come out. */
export function trips(h: Home): Trip[] {
  return h.fridges.map((fridge) => {
    const ready = h.open.filter((l) => l.point_id === fridge.id && l.supplier_status === "ready"), gone = h.items.filter((i) => i.point_id === fridge.id && mustGo(i));
    const orders = ready.reduce((a, l) => a + doorsFor({ variant: l.variant, units: l.waiting }), 0);
    const photos = [...new Set([...ready.map((l) => l.photo), ...fridge.refillPhotos, ...gone.map((i) => i.photo)].filter((p): p is string => !!p))];
    return { fridge, orders, sale: fridge.refill, out: gone.length, n: orders + fridge.refill + gone.length, photos };
  });
}

// ── Loading ──
/** One door to open, for one item. "close" = a door from before that was never closed (`taking` = something was being taken out). Units are pieces, grams for kg. */
export type Job = { kind: "out" | "order" | "sale" | "close"; productId: string; variant: Variant; name: L10n | null; photo: string | null; units: number; orderId?: string; item?: number; taking?: boolean; bestBefore?: string };
/** Take-outs first (they free doors), then orders, then things for sale. */
export const sortJobs = (jobs: Job[]) => { const rank = { close: 0, out: 1, order: 2, sale: 3 }; return [...jobs].sort((a, b) => rank[a.kind] - rank[b.kind]); };
