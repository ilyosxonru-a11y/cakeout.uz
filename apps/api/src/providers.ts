// Payment providers behind one interface. What exists today:
//  · simulated  — the demo pay page (DEMO_PAYMENTS=1). Approves or fails on a button; no money moves.
//  · telegram   — Telegram Payments with Click / Payme / Uzum as the provider (needs PAYMENT_TOKEN_<METHOD>).
//  · direct     — Click / Payme / Uzum merchant APIs. NOT implemented: they need merchant accounts and the
//                 providers' official documentation (signatures, callback formats). Listed so the gap is visible.
import type { Env } from "./env";

export type Method = "click" | "payme" | "uzum";
export const METHODS: Method[] = ["click", "payme", "uzum"];
export type ProviderId = "simulated" | "telegram" | "direct";

export const HOLD_MINUTES = 30;

const telegramToken = (env: Env, m: Method) => (m === "click" ? env.PAYMENT_TOKEN_CLICK : m === "payme" ? env.PAYMENT_TOKEN_PAYME : env.PAYMENT_TOKEN_UZUM);

/** Which provider takes payments for this method right now, or null if none can. */
export function providerFor(env: Env, m: Method): ProviderId | null {
  if (env.DEMO_PAYMENTS === "1") return "simulated";
  if (telegramToken(env, m)) return "telegram";
  return null; // "direct" stays off until it is built against official docs
}

/** Where the customer goes to pay. */
export function checkoutUrl(env: Env, provider: ProviderId, orderId: string, m: Method) {
  return provider === "simulated" ? `${env.SITE_ORIGIN}/pay/?order=${orderId}&method=${m}` : `https://t.me/${env.BOT_USERNAME}?start=pay_${orderId}`;
}

/** Public list for the checkout page: which methods can be paid now and how. */
export const methodStatus = (env: Env) => METHODS.map((m) => ({
  method: m,
  provider: providerFor(env, m),
  available: providerFor(env, m) !== null,
  direct: "needs_merchant_docs" as const,
}));

/** A 30-minute hold on the fridge stock starts when the order is created. */
export const holdExpiresAt = (createdAt: string) => new Date(new Date(`${createdAt.replace(" ", "T")}Z`).getTime() + HOLD_MINUTES * 60_000).toISOString().slice(0, 19).replace("T", " ");
export const holdExpired = (createdAt: string) => new Date(`${createdAt.replace(" ", "T")}Z`).getTime() + HOLD_MINUTES * 60_000 <= Date.now();
