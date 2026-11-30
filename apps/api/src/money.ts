// Payment split and payout-account rules.

export type Fees = { platformBp: number; pointOwnerBp: number }; // basis points: 100 = 1%
export const MAX_TOTAL_FEE_BP = 5000; // safety cap: fees together can't exceed 50%

/**
 * Split one supplier's part of an order (in UZS, whole sums).
 * Fees are rounded to the nearest so'm; the supplier gets exactly what's left, so parts always add up.
 */
export function splitPart(subtotal: number, fees: Fees) {
  const platform = Math.round((subtotal * fees.platformBp) / 10_000);
  const pointOwner = Math.round((subtotal * fees.pointOwnerBp) / 10_000);
  return { platform, pointOwner, supplier: subtotal - platform - pointOwner };
}

export function validFees(f: Partial<Fees>): string | null {
  for (const v of [f.platformBp, f.pointOwnerBp]) if (!Number.isInteger(v) || (v as number) < 0) return "bad_fee";
  if ((f.platformBp as number) + (f.pointOwnerBp as number) > MAX_TOTAL_FEE_BP) return "fees_too_high";
  return null;
}

export type PayoutMethod = "bank" | "click" | "payme";
export type PayoutDetails = { holder: string; account?: string; mfo?: string; inn?: string; phone?: string };

const digits = (s: unknown) => String(s ?? "").replace(/\D/g, "");

/** Validate and normalise payout details. Returns the cleaned object or an error code. */
export function cleanPayout(method: unknown, d: Partial<PayoutDetails>): { method: PayoutMethod; details: PayoutDetails } | { error: string } {
  const holder = String(d?.holder ?? "").trim().slice(0, 120);
  if (holder.length < 3) return { error: "holder_required" };
  if (method === "bank") {
    const account = digits(d.account), mfo = digits(d.mfo), inn = digits(d.inn);
    if (account.length !== 20) return { error: "bad_account" };      // Uzbek settlement account: 20 digits
    if (mfo.length !== 5) return { error: "bad_mfo" };               // bank MFO code: 5 digits
    if (inn.length !== 9 && inn.length !== 14) return { error: "bad_inn" }; // INN (9) or PINFL (14)
    return { method, details: { holder, account, mfo, inn } };
  }
  if (method === "click" || method === "payme") {
    const phone = digits(d.phone);
    if (!/^998\d{9}$/.test(phone)) return { error: "bad_phone" };
    return { method, details: { holder, phone: `+${phone}` } };
  }
  return { error: "bad_method" };
}

/** What the owner sees back: enough to recognise the account, never the full number. */
export function maskPayout(method: string | null, raw: string | null) {
  if (!method || !raw) return null;
  if (method === "demo") return { method, holder: "Demo" };
  const d = JSON.parse(raw) as PayoutDetails;
  const tail = (s?: string) => (s ? `•••• ${s.slice(-4)}` : undefined);
  return method === "bank"
    ? { method, holder: d.holder, account: tail(d.account), mfo: d.mfo }
    : { method, holder: d.holder, phone: tail(d.phone) };
}
