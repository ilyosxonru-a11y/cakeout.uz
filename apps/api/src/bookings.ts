// Refrigerator cell bookings: suppliers reserve space at a pickup point for a day, ahead of time.
import type { Env } from "./env";

export const BOOK_MIN_DAYS_AHEAD = 1;  // from tomorrow
export const BOOK_MAX_DAYS_AHEAD = 30; // up to a month ahead

/** Today's date in Tashkent (UTC+5, no DST) as YYYY-MM-DD. */
export function tashkentDay(now = Date.now(), offsetDays = 0): string {
  return new Date(now + 5 * 3600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

/** Is `day` a real date within the bookable window? */
export function bookableDay(day: string, now = Date.now()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day + "T00:00:00Z"))) return false;
  if (new Date(day + "T00:00:00Z").toISOString().slice(0, 10) !== day) return false; // e.g. 2026-02-30
  return day >= tashkentDay(now, BOOK_MIN_DAYS_AHEAD) && day <= tashkentDay(now, BOOK_MAX_DAYS_AHEAD);
}

export function nextDays(n: number, now = Date.now()): string[] {
  return Array.from({ length: n }, (_, i) => tashkentDay(now, BOOK_MIN_DAYS_AHEAD + i));
}

/**
 * Reserve cells atomically: the insert only happens if the point still has enough free cells that
 * day, so two suppliers booking at the same moment can never overbook a refrigerator.
 */
export async function bookCells(env: Env, supplierId: string, pointId: string, day: string, cells: number, note: string) {
  const r = await env.DB.prepare(
    `INSERT INTO bookings (supplier_id, point_id, day, cells, note)
     SELECT ?, ?, ?, ?, ?
     WHERE (SELECT cells FROM points WHERE id = ? AND active = 1)
         - COALESCE((SELECT SUM(cells) FROM bookings WHERE point_id = ? AND day = ? AND status = 'booked'), 0) >= ?`,
  ).bind(supplierId, pointId, day, cells, note, pointId, pointId, day, cells).run();
  return r.meta.changes ? (r.meta.last_row_id as number) : null;
}

/** Free and own-booked cells per point and day, for the given points and days. */
export async function availability(env: Env, pointIds: string[], days: string[], supplierId: string) {
  if (!pointIds.length) return [];
  const q = (n: number) => Array(n).fill("?").join(",");
  const { results: caps } = await env.DB.prepare(`SELECT id, cells FROM points WHERE active = 1 AND id IN (${q(pointIds.length)})`)
    .bind(...pointIds).all<{ id: string; cells: number }>();
  const { results: used } = await env.DB.prepare(
    `SELECT point_id, day, SUM(cells) AS used, SUM(CASE WHEN supplier_id = ? THEN cells ELSE 0 END) AS mine
     FROM bookings WHERE status = 'booked' AND point_id IN (${q(pointIds.length)}) AND day IN (${q(days.length)}) GROUP BY point_id, day`,
  ).bind(supplierId, ...pointIds, ...days).all<{ point_id: string; day: string; used: number; mine: number }>();
  const key = (p: string, d: string) => `${p}|${d}`;
  const u = new Map(used.map((r) => [key(r.point_id, r.day), r]));
  return caps.map((p) => ({
    pointId: p.id,
    cells: p.cells,
    days: days.map((d) => {
      const r = u.get(key(p.id, d));
      return { day: d, free: p.cells - (r?.used ?? 0), mine: r?.mine ?? 0 };
    }),
  }));
}
