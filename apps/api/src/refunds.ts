// Refunds made by CakeOut admins: whole orders or single lines.
// Money: in demo mode nothing has to be sent back; with real payments the admin returns the money in the
// Click / Payme / Uzum merchant cabinet (Telegram has no refund call for these providers) and records it here.
// Ledger: each refund adds negative rows per party, so balances, monthly income and payouts stay right
// even when a supplier was already paid out.
import type { Env } from "./env";
import { json } from "./env";
import { splitPart, type Fees } from "./money";
import { recheckOrder, refundItems } from "./doors";
import { putBackStock, stockUnits, type Variant } from "./sales";
import { esc, fmtSum, nameIn, sendMessage } from "./telegram";
import { applyRefundToPayment } from "./payments";
import { cancelAssignment } from "./locker";

export type RefundLine = { productId: string; variant: Variant; qty: number };
export type RefundRequest = { lines?: RefundLine[]; all?: boolean; reason: string; restock?: boolean };
type Item = { product_id: string; variant: Variant; supplier_id: string; qty: number; refunded_qty: number; price: number; reserved: number; name: string; supplier_status: string };
type Order = { id: string; user_tg_id: number; point_id: string; status: string; total: number; refunded_amount: number; demo_paid: number; fee_platform_bp: number | null; fee_point_owner_bp: number | null; lang: string | null };

export const REFUNDABLE = ["paid", "preparing", "ready", "picked_up"];

const T = {
  customer: {
    uz: "↩️ Buyurtma #{id} bo'yicha {amount} qaytarildi.\n💬 {reason}\n\n{lines}\n\nPul to'lov qilingan hisobingizga qaytadi.",
    ru: "↩️ По заказу #{id} оформлен возврат {amount}.\n💬 {reason}\n\n{lines}\n\nДеньги вернутся на счёт, с которого вы платили.",
  },
  supplier: {
    uz: "↩️ Buyurtma #{id}: CakeOut {amount} qaytardi. Balansingiz shunga mos kamaydi.\n💬 {reason}\n\n{lines}",
    ru: "↩️ Заказ #{id}: CakeOut оформил возврат {amount}. Ваш баланс уменьшен соответственно.\n💬 {reason}\n\n{lines}",
  },
} as const;
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");
const unitLabel = (v: Variant, qty: number, lg: "uz" | "ru") => (v === "kg" ? `${qty * 100} g` : `${qty}${v === "portion" ? (lg === "ru" ? " порц." : " porsiya") : ""}`);

/** Ledger rows for one supplier's part when its live subtotal drops from `before` to `after`. */
export function refundDeltas(before: number, after: number, fees: Fees, rent: boolean) {
  const a = splitPart(before, fees);
  const b = splitPart(after, fees);
  const platform = b.platform - a.platform;
  const owner = b.pointOwner - a.pointOwner;
  const supplier = b.supplier - a.supplier;
  // Rent contract: the fridge share stayed with CakeOut, so it comes back from CakeOut too.
  return rent ? { platform: platform + owner, pointOwner: 0, supplier } : { platform, pointOwner: owner, supplier };
}

export async function refundOrder(env: Env, orderId: string, req: RefundRequest, adminId: number): Promise<{ error: string } | { refundId: number; amount: number; status: string }> {
  const reason = (req.reason ?? "").trim().slice(0, 500);
  if (reason.length < 3) return { error: "reason_required" };
  const o = await env.DB.prepare(
    `SELECT o.*, u.lang FROM orders o JOIN users u ON u.tg_id = o.user_tg_id WHERE o.id = ?`,
  ).bind(orderId).first<Order>();
  if (!o) return { error: "not_found" };
  if (!REFUNDABLE.includes(o.status)) return { error: "not_refundable" };
  const { results: items } = await env.DB.prepare(`SELECT * FROM order_items WHERE order_id = ?`).bind(orderId).all<Item>();

  // What to refund: everything still unrefunded, or the given lines (each within what's left).
  const want = new Map<string, number>();
  if (req.all) for (const i of items) { if (i.qty > i.refunded_qty) want.set(`${i.product_id}|${i.variant}`, i.qty - i.refunded_qty); }
  else for (const l of req.lines ?? []) {
    if (!Number.isInteger(l.qty) || l.qty <= 0) return { error: "bad_qty" };
    const k = `${l.productId}|${l.variant ?? "whole"}`;
    want.set(k, (want.get(k) ?? 0) + l.qty);
  }
  if (!want.size) return { error: "nothing_to_refund" };
  const picked: { item: Item; qty: number }[] = [];
  for (const [k, qty] of want) {
    const item = items.find((i) => `${i.product_id}|${i.variant}` === k);
    if (!item) return { error: `unknown_line:${k}` };
    if (qty > item.qty - item.refunded_qty) return { error: `too_much:${k}` };
    picked.push({ item, qty });
  }
  const amount = picked.reduce((a, p) => a + p.item.price * p.qty, 0);
  const restock = !!req.restock && o.status !== "picked_up";

  // Ledger: per supplier part, only if its sale rows are still live (a rejected part was already cancelled).
  const { results: saleRows } = await env.DB.prepare(
    `SELECT supplier_id, party_type, party_id, status FROM order_splits WHERE order_id = ? AND refund_id = 0`,
  ).bind(orderId).all<{ supplier_id: string; party_type: string; party_id: string; status: string }>();
  const fees: Fees = { platformBp: o.fee_platform_bp ?? 0, pointOwnerBp: o.fee_point_owner_bp ?? 0 };

  const ins = await env.DB.prepare(
    `INSERT INTO refunds (order_id, amount, reason, lines, method, restocked, created_by) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
  ).bind(orderId, amount, reason, JSON.stringify(picked.map((p) => ({ productId: p.item.product_id, variant: p.item.variant, qty: p.qty, amount: p.item.price * p.qty }))),
    o.demo_paid ? "demo" : "manual", restock ? 1 : 0, adminId).first<{ id: number }>();
  const refundId = ins!.id;

  const stmts: D1PreparedStatement[] = [];
  const suppliers = [...new Set(picked.map((p) => p.item.supplier_id))];
  for (const sid of suppliers) {
    const rows = saleRows.filter((r) => r.supplier_id === sid);
    if (!rows.length || rows.every((r) => r.status === "cancelled")) continue;
    const live = (i: Item) => (i.qty - i.refunded_qty) * i.price;
    const before = items.filter((i) => i.supplier_id === sid).reduce((a, i) => a + live(i), 0);
    const cut = picked.filter((p) => p.item.supplier_id === sid).reduce((a, p) => a + p.item.price * p.qty, 0);
    const rent = !rows.some((r) => r.party_type === "point_owner");
    const d = refundDeltas(before, before - cut, fees, rent);
    const add = (type: string, id: string, amt: number) => amt && stmts.push(env.DB.prepare(
      `INSERT INTO order_splits (order_id, supplier_id, party_type, party_id, amount, refund_id) VALUES (?, ?, ?, ?, ?, ?)`,
    ).bind(orderId, sid, type, id, amt, refundId));
    add("platform", "cakeout", d.platform);
    if (!rent) add("point_owner", o.point_id, d.pointOwner);
    add("supplier", sid, d.supplier);
  }
  for (const p of picked) stmts.push(env.DB.prepare(`UPDATE order_items SET refunded_qty = refunded_qty + ? WHERE order_id = ? AND product_id = ? AND variant = ?`)
    .bind(p.qty, orderId, p.item.product_id, p.item.variant));
  for (const sid of suppliers) stmts.push(env.DB.prepare(`UPDATE order_suborders SET refunded_amount = refunded_amount + ?, updated_at = datetime('now') WHERE order_id = ? AND supplier_id = ?`)
    .bind(picked.filter((p) => p.item.supplier_id === sid).reduce((a, p) => a + p.item.price * p.qty, 0), orderId, sid));
  const fully = items.every((i) => i.qty - i.refunded_qty === (picked.find((p) => p.item === i)?.qty ?? 0));
  const status = fully ? "refunded" : o.status;
  stmts.push(env.DB.prepare(`UPDATE orders SET refunded_amount = refunded_amount + ?, status = ?, updated_at = datetime('now') WHERE id = ?`).bind(amount, status, orderId));
  await env.DB.batch(stmts);
  await applyRefundToPayment(env, orderId, amount, refundId);
  if (status === "refunded") await cancelAssignment(env, orderId);

  // Unpicked items that came from the fridge go back on sale.
  if (restock) for (const p of picked) if (p.item.reserved) await putBackStock(env, o.point_id, p.item.product_id, p.item.variant, p.qty);
  // The same for items behind their own doors; without "back on sale" the bakery is asked to take them out.
  const doorsOf = new Map<string, string[]>();
  if (o.status !== "picked_up") for (const sid of suppliers)
    doorsOf.set(sid, await refundItems(env, orderId, picked.filter((p) => p.item.supplier_id === sid).map((p) => ({ productId: p.item.product_id, variant: p.item.variant, units: stockUnits(p.item.variant, p.qty) })), restock));
  if (!fully) await recheckOrder(env, orderId);

  // Tell the customer and each supplier involved.
  const lg = o.lang === "ru" ? "ru" : "uz";
  const lineText = (ps: typeof picked, l: "uz" | "ru") => ps.map((p) => `• ${nameIn(p.item.name, l, p.item.product_id)} × ${unitLabel(p.item.variant, p.qty, l)} — ${fmtSum(p.item.price * p.qty)}`).join("\n");
  await sendMessage(env, o.user_tg_id, fill(T.customer[lg], { id: o.id, amount: fmtSum(amount), reason: esc(reason), lines: lineText(picked, lg) }));
  const { results: owners } = await env.DB.prepare(
    `SELECT s.id, s.owner_tg_id, u.lang FROM suppliers s LEFT JOIN users u ON u.tg_id = s.owner_tg_id WHERE s.id IN (${suppliers.map(() => "?").join(",")})`,
  ).bind(...suppliers).all<{ id: string; owner_tg_id: number | null; lang: string | null }>();
  for (const s of owners) {
    if (!s.owner_tg_id) continue;
    const sl = s.lang === "ru" ? "ru" : "uz";
    const mine = picked.filter((p) => p.item.supplier_id === s.id);
    await sendMessage(env, s.owner_tg_id, fill(T.supplier[sl], { id: o.id, amount: fmtSum(mine.reduce((a, p) => a + p.item.price * p.qty, 0)), reason: esc(reason), lines: lineText(mine, sl) })
      + (doorsOf.get(s.id)?.length ? `\n\n🚪 ${doorsOf.get(s.id)!.join(", ")}: ${restock ? (sl === "ru" ? "снова в продаже" : "qayta sotuvda") : (sl === "ru" ? "заберите, пожалуйста, из холодильника" : "iltimos, muzlatgichdan olib keting")}` : ""));
  }
  return { refundId, amount, status };
}

/** Orders that need a refund decision: a supplier rejected some lines that aren't refunded yet. */
export async function refundQueue(env: Env) {
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT o.id FROM orders o JOIN order_items i ON i.order_id = o.id
     WHERE o.status IN (${REFUNDABLE.map(() => "?").join(",")}) AND i.supplier_status = 'rejected' AND i.refunded_qty < i.qty
     ORDER BY o.created_at DESC LIMIT 50`,
  ).bind(...REFUNDABLE).all<{ id: string }>();
  return Promise.all(results.map((r) => orderDetail(env, r.id)));
}

/** One order with lines and refunds, for the admin refund screen. */
export async function orderDetail(env: Env, id: string) {
  const o = await env.DB.prepare(
    `SELECT o.id, o.status, o.total, o.refunded_amount, o.point_id, o.pay_method, o.demo_paid, o.created_at, o.paid_at, o.picked_up_at,
       u.first_name, u.username, u.tg_id FROM orders o JOIN users u ON u.tg_id = o.user_tg_id WHERE o.id = ?`,
  ).bind(id).first<Record<string, unknown>>();
  if (!o) return null;
  const [{ results: items }, { results: refunds }] = await Promise.all([
    env.DB.prepare(`SELECT i.product_id, i.variant, i.supplier_id, s.name AS supplier, i.qty, i.refunded_qty, i.price, i.unit_weight_g, i.name, i.supplier_status, i.reserved
      FROM order_items i JOIN suppliers s ON s.id = i.supplier_id WHERE i.order_id = ?`).bind(id).all<Record<string, unknown>>(),
    env.DB.prepare(`SELECT id, amount, reason, lines, method, restocked, created_at FROM refunds WHERE order_id = ? ORDER BY id`).bind(id).all<Record<string, unknown>>(),
  ]);
  const locker = await env.DB.prepare(`SELECT a.status, a.compartment_id, c.label, a.assigned_at, a.loaded_at, a.opened_at, a.collected_at, a.note
    FROM locker_assignments a JOIN compartments c ON c.id = a.compartment_id WHERE a.order_id = ?`).bind(id).first();
  const { results: doors } = await env.DB.prepare(`SELECT d.status, d.compartment_id, c.label, d.product_id, d.variant, d.qty, d.loaded_at, d.opened_at, d.done_at
    FROM door_items d JOIN compartments c ON c.id = d.compartment_id WHERE d.order_id = ? ORDER BY d.id`).bind(id).all();
  return {
    ...o,
    locker,
    doors, // items the bakery put behind doors itself
    refundable: REFUNDABLE.includes(o.status as string),
    items: items.map((i) => ({ ...i, name: json(i.name as string, null) })),
    refunds: refunds.map((r) => ({ ...r, lines: json(r.lines as string, []) })),
  };
}
