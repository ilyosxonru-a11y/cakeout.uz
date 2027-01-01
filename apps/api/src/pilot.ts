// Pilot setup: real fridges added by admins, and one switch that hides/shows the sample catalog
// (sample fridges + sample bakeries, and with them all their products and stock).
import type { Env } from "./env";

type L = { uz?: string; ru?: string; en?: string };
export type PointInput = { name: L; address: L; region: string; kind: "locker" | "kiosk"; lat: number; lng: number; hours: string; cells: number; active?: boolean };

export async function demoCatalogOn(env: Env) {
  const r = await env.DB.prepare(`SELECT value FROM settings WHERE key = 'demo_catalog'`).first<{ value: string }>();
  return r?.value !== "0";
}

/** Show or hide the sample catalog. Every listing already filters active points and approved suppliers. */
export async function setDemoCatalog(env: Env, on: boolean) {
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('demo_catalog', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`).bind(on ? "1" : "0"),
    env.DB.prepare(`UPDATE points SET active = ? WHERE is_demo = 1`).bind(on ? 1 : 0),
    env.DB.prepare(`UPDATE suppliers SET status = ? WHERE is_demo = 1`).bind(on ? "approved" : "paused"),
  ]);
}

/** Readiness numbers for the admin's pilot card. */
export async function pilotStatus(env: Env) {
  const n = async (sql: string) => (await env.DB.prepare(sql).first<{ n: number }>())?.n ?? 0;
  const [realPoints, realPointsOwned, realSuppliers, realProducts, realStock, paidOrders] = await Promise.all([
    n(`SELECT COUNT(*) AS n FROM points WHERE is_demo = 0 AND active = 1`),
    n(`SELECT COUNT(*) AS n FROM points WHERE is_demo = 0 AND active = 1 AND owner_name IS NOT NULL`),
    n(`SELECT COUNT(*) AS n FROM suppliers WHERE is_demo = 0 AND status = 'approved' AND payout_method IS NOT NULL`),
    n(`SELECT COUNT(*) AS n FROM products p JOIN suppliers s ON s.id = p.supplier_id WHERE s.is_demo = 0 AND p.review_status = 'approved' AND p.active = 1`),
    n(`SELECT (SELECT COUNT(*) FROM point_stock st JOIN points pt ON pt.id = st.point_id JOIN products p ON p.id = st.product_id JOIN suppliers s ON s.id = p.supplier_id
       WHERE pt.is_demo = 0 AND s.is_demo = 0 AND st.qty > 0)
       + (SELECT COUNT(*) FROM door_items d JOIN points pt ON pt.id = d.point_id JOIN suppliers s ON s.id = d.supplier_id WHERE pt.is_demo = 0 AND s.is_demo = 0 AND d.status = 'for_sale') AS n`),
    n(`SELECT COUNT(*) AS n FROM orders WHERE paid_at IS NOT NULL`),
  ]);
  return { demoCatalog: await demoCatalogOn(env), demoPayments: env.DEMO_PAYMENTS === "1", realPoints, realPointsOwned, realSuppliers, realProducts, realStock, paidOrders };
}

// Uzbekistan's rough bounding box: catches swapped or mistyped coordinates.
const inUz = (lat: number, lng: number) => lat >= 37 && lat <= 46 && lng >= 55.5 && lng <= 73.5;
const txt = (v: unknown, min: number, max: number) => typeof v === "string" && v.trim().length >= min && v.trim().length <= max;

export async function validatePoint(env: Env, p: Partial<PointInput>): Promise<string | null> {
  if (!txt(p.name?.uz, 2, 80)) return "name_uz_required";
  if (!txt(p.address?.uz, 3, 160)) return "address_required";
  if (!(p.kind === "locker" || p.kind === "kiosk")) return "bad_kind";
  if (typeof p.lat !== "number" || typeof p.lng !== "number" || !inUz(p.lat, p.lng)) return "bad_location";
  if (!txt(p.hours, 3, 40)) return "bad_hours";
  if (!Number.isInteger(p.cells) || (p.cells as number) < 1 || (p.cells as number) > 200) return "bad_cells";
  const r = await env.DB.prepare(`SELECT 1 AS ok FROM regions WHERE id = ?`).bind(p.region ?? "").first();
  return r ? null : "bad_region";
}

const clean = (l: L | undefined) => JSON.stringify({ uz: (l?.uz ?? "").trim(), ru: (l?.ru ?? "").trim() || (l?.uz ?? "").trim(), en: (l?.en ?? "").trim() || (l?.uz ?? "").trim() });
const slug = (s: string) => s.toLowerCase().replace(/[ʻʼ'`]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "point";

export async function createPoint(env: Env, p: PointInput) {
  const base = `${p.region.slice(0, 3)}-${slug(p.name.uz!)}`;
  let id = base;
  for (let i = 2; await env.DB.prepare(`SELECT 1 FROM points WHERE id = ?`).bind(id).first(); i++) id = `${base}-${i}`;
  await env.DB.prepare(
    `INSERT INTO points (id, region_id, kind, name, address, lat, lng, hours, cells, active, is_demo, load_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
  ).bind(id, p.region, p.kind, clean(p.name), clean(p.address), p.lat, p.lng, p.hours.trim(), p.cells, p.active === false ? 0 : 1, newLoadCode()).run();
  return id;
}

/** The 6 digits on a fridge's sticker: bakers scan or type them to open its doors. */
const newLoadCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
export async function renewLoadCode(env: Env, id: string) {
  const code = newLoadCode();
  return (await env.DB.prepare(`UPDATE points SET load_code = ? WHERE id = ?`).bind(code, id).run()).meta.changes ? code : null;
}

export async function updatePoint(env: Env, id: string, p: PointInput) {
  const r = await env.DB.prepare(
    `UPDATE points SET region_id = ?, kind = ?, name = ?, address = ?, lat = ?, lng = ?, hours = ?, cells = ?, active = ? WHERE id = ?`,
  ).bind(p.region, p.kind, clean(p.name), clean(p.address), p.lat, p.lng, p.hours.trim(), p.cells, p.active === false ? 0 : 1, id).run();
  return r.meta.changes > 0;
}

export async function createRegion(env: Env, name: L): Promise<{ id: string } | { error: string }> {
  if (!txt(name?.uz, 2, 40)) return { error: "name_uz_required" };
  const id = slug(name.uz!);
  if (await env.DB.prepare(`SELECT 1 FROM regions WHERE id = ?`).bind(id).first()) return { error: "region_exists" };
  await env.DB.prepare(`INSERT INTO regions (id, name) VALUES (?, ?)`).bind(id, clean(name)).run();
  return { id };
}
