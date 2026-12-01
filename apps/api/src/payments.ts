// Payment records: one row per successful charge, plus every provider event (deduplicated), so duplicate
// callbacks are visible and harmless, and refunds update the payment they belong to.
import type { Env } from "./env";

export type Provider = "demo" | "telegram_click" | "telegram_payme" | "telegram_uzum" | "click" | "payme" | "uzum";

export async function paymentEvent(env: Env, e: { orderId: string | null; paymentId?: number | null; provider: string; type: string; eventId?: string | null; amount?: number | null; payload?: unknown }) {
  const r = await env.DB.prepare(
    `INSERT OR IGNORE INTO payment_events (order_id, payment_id, provider, type, provider_event_id, amount, payload) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).bind(e.orderId, e.paymentId ?? null, e.provider, e.type, e.eventId ?? null, e.amount ?? null, e.payload === undefined ? null : JSON.stringify(e.payload).slice(0, 4000)).run();
  return r.meta.changes === 1;
}

/** Record a successful charge. Returns duplicate=true when this provider reference was already recorded. */
export async function recordPayment(env: Env, orderId: string, provider: Provider, ref: string, amount: number, payload?: unknown) {
  const ins = await env.DB.prepare(
    `INSERT OR IGNORE INTO payments (order_id, provider, provider_ref, amount, status) VALUES (?, ?, ?, ?, 'succeeded') RETURNING id`,
  ).bind(orderId, provider, ref, amount).first<{ id: number }>();
  const id = ins?.id ?? (await env.DB.prepare(`SELECT id FROM payments WHERE provider = ? AND provider_ref = ?`).bind(provider, ref).first<{ id: number }>())?.id ?? null;
  // The first callback is "succeeded"; any later copy of the same charge is logged as "duplicate".
  const first = await paymentEvent(env, { orderId, paymentId: id, provider, type: "succeeded", eventId: `${provider}:${ref}:succeeded`, amount, payload });
  if (!first) await paymentEvent(env, { orderId, paymentId: id, provider, type: "duplicate", amount, payload });
  return { paymentId: id, duplicate: !ins };
}

/** After a refund: reduce the order's payment and log the event. */
export async function applyRefundToPayment(env: Env, orderId: string, amount: number, refundId: number) {
  const p = await env.DB.prepare(`SELECT id, provider, amount, refunded_amount FROM payments WHERE order_id = ? ORDER BY id LIMIT 1`).bind(orderId)
    .first<{ id: number; provider: string; amount: number; refunded_amount: number }>();
  if (!p) return;
  const refunded = Math.min(p.amount, p.refunded_amount + amount);
  await env.DB.prepare(`UPDATE payments SET refunded_amount = ?, status = ?, updated_at = datetime('now') WHERE id = ?`)
    .bind(refunded, refunded >= p.amount ? "refunded" : "partially_refunded", p.id).run();
  await paymentEvent(env, { orderId, paymentId: p.id, provider: p.provider, type: "refund", eventId: `refund:${refundId}`, amount });
}
