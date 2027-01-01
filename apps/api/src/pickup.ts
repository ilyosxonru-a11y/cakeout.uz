// Pickup day for cakes baked to order (Tashkent dates, UTC+5).

export const MAX_PICKUP_DAYS = 14;
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);

/** 1 = Monday … 7 = Sunday, as in suppliers.days_off. */
export const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;

/** Tomorrow if every baker's order cut-off hour is still ahead today, otherwise the day after. */
export function earliestPickup(cutoffHours: number[], now = Date.now()) {
  const local = new Date(now + 5 * 3600_000);
  const late = cutoffHours.some((h) => local.getUTCHours() >= h);
  return addDays(local.toISOString().slice(0, 10), late ? 2 : 1);
}

export const validPickupDate = (day: string, earliest: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(`${day}T00:00:00Z`)) && addDays(day, 0) === day && day >= earliest && day < addDays(earliest, MAX_PICKUP_DAYS);

/** Pickup codes start counting from the pickup day, so a cake ordered for next week doesn't expire before it's baked. */
export const codeExpiry = (pickupDate: string | null | undefined, hours: number, now = Date.now()) => {
  const from = pickupDate ? Math.max(now, Date.parse(`${pickupDate}T00:00:00Z`) - 5 * 3600_000) : now;
  return new Date(from + hours * 3600_000).toISOString().slice(0, 19).replace("T", " ");
};
