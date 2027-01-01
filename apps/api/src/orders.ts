// Order lifecycle shared by the website API and the bot.
import type { Env } from "./env";
import { json } from "./env";
import { esc, fmtSum, sendMessage } from "./telegram";
import { splitPart, type Fees } from "./money";
import { checkLowStock } from "./lowstock";
import { credentialFor } from "./security";
import { recordPayment, type Provider } from "./payments";

type L10n = { uz: string; ru: string; en: string };
export type SupplierStatus = "accepted" | "ready" | "handed_over" | "rejected";

const T = {
  paid: { uz: "✅ To'lov qabul qilindi! Buyurtma #{id} tayyorlanmoqda. Tayyor bo'lganda olish kodini yuboramiz.", ru: "✅ Оплата получена! Заказ #{id} готовится. Когда он будет готов, пришлём код получения." },
  paidQr: { uz: "✅ To'lov qabul qilindi! Buyurtma #{id}\n📍 {point}\n\nQR kodingiz tayyor — uni muzlatgichdagi o'quvchiga ko'rsating, eshik o'zi ochiladi. 🔑 Zaxira kod: <b>{code}</b>", ru: "✅ Оплата получена! Заказ #{id}\n📍 {point}\n\nВаш QR-код готов — покажите его считывателю на холодильнике, дверь откроется сама. 🔑 Запасной код: <b>{code}</b>" },
  qrBtn: { uz: "🔳 QR kodni ochish", ru: "🔳 Открыть QR-код" },
  accepted: { uz: "👩‍🍳 Qandolatchi buyurtma #{id} ni tayyorlashni boshladi.", ru: "👩‍🍳 Кондитер начал готовить заказ #{id}." },
  prepared: { uz: "📦 Buyurtma #{id} tayyorlandi va muzlatgichga olib ketilmoqda ({point}). Qo'yilishi bilan yacheyka va kodni yuboramiz.", ru: "📦 Заказ #{id} приготовлен и едет в холодильник ({point}). Как только его положат, пришлём ячейку и код." },
  rejected: { uz: "⚠️ Buyurtma #{id}dagi ba'zi mahsulotlarni qandolatchi tayyorlay olmaydi. Pul qaytariladi — operator siz bilan bog'lanadi.", ru: "⚠️ Кондитер не может приготовить часть заказа #{id}. Деньги вернём — с вами свяжется оператор." },
  newOrder: { uz: "🆕 Yangi buyurtma #{id}\n📍 {point}{day}\n\n{lines}\n\nJami: <b>{total}</b>", ru: "🆕 Новый заказ #{id}\n📍 {point}{day}\n\n{lines}\n\nИтого: <b>{total}</b>" },
  accept: { uz: "✅ Qabul qilish", ru: "✅ Принять" },
  reject: { uz: "✖️ Rad etish", ru: "✖️ Отклонить" },
  readyBtn: { uz: "📦 Tayyor", ru: "📦 Готово" },
} as const;

const pick = (lang: string) => (lang === "ru" ? "ru" : "uz");
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");

async function orderContext(env: Env, orderId: string) {
  return env.DB.prepare(
    `SELECT o.*, u.lang, p.name AS point_name FROM orders o JOIN users u ON u.tg_id = o.user_tg_id JOIN points p ON p.id = o.point_id WHERE o.id = ?`,
  ).bind(orderId).first<{ id: string; user_tg_id: number; point_id: string; status: string; total: number; cell: string | null; lang: string; point_name: string; pickup_date: string | null }>();
}

/** After a successful payment: mark paid, tell the customer, send each supplier its part with action buttons. */
export async function getFees(env: Env): Promise<Fees> {
  const { results } = await env.DB.prepare(`SELECT key, value FROM settings WHERE key IN ('fee_platform_bp', 'fee_point_owner_bp')`).all<{ key: string; value: string }>();
  const m = Object.fromEntries(results.map((r) => [r.key, Number(r.value)]));
  return { platformBp: m.fee_platform_bp ?? 100, pointOwnerBp: m.fee_point_owner_bp ?? 100 };
}

/**
 * Record who gets what for a paid order: for each supplier's part, the platform fee, the
 * pickup-point (refrigerator) owner fee, and the supplier's remainder. Rates are frozen on the order.
 */
async function recordSplits(env: Env, orderId: string) {
  const fees = await getFees(env);
  const o = await env.DB.prepare(
    `SELECT o.point_id, p.contract_type, p.contract_fee_bp FROM orders o JOIN points p ON p.id = o.point_id WHERE o.id = ?`,
  ).bind(orderId).first<{ point_id: string; contract_type: string; contract_fee_bp: number | null }>();
  if (!o) return;
  const rent = o.contract_type === "rent";
  if (!rent && o.contract_fee_bp !== null) fees.pointOwnerBp = o.contract_fee_bp; // this owner's own % rate
  const { results: parts } = await env.DB.prepare(
    `SELECT supplier_id, SUM(price * qty) AS subtotal FROM order_items WHERE order_id = ? GROUP BY supplier_id`,
  ).bind(orderId).all<{ supplier_id: string; subtotal: number }>();
  const rows = parts.flatMap((p) => {
    const s = splitPart(p.subtotal, fees);
    // Rent contract: the refrigerator share stays with CakeOut, which pays the owner a fixed monthly rent.
    const rows: [string, string, number][] = rent
      ? [["platform", "cakeout", s.platform + s.pointOwner], ["supplier", p.supplier_id, s.supplier]]
      : [["platform", "cakeout", s.platform], ["point_owner", o.point_id, s.pointOwner], ["supplier", p.supplier_id, s.supplier]];
    return rows.map(([type, id, amount]) =>
      env.DB.prepare(`INSERT OR IGNORE INTO order_splits (order_id, supplier_id, party_type, party_id, amount) VALUES (?, ?, ?, ?, ?)`)
        .bind(orderId, p.supplier_id, type, id, amount));
  });
  await env.DB.batch([
    env.DB.prepare(`UPDATE orders SET fee_platform_bp = ?, fee_point_owner_bp = ? WHERE id = ?`).bind(fees.platformBp, fees.pointOwnerBp, orderId),
    ...rows,
  ]);
}

export async function onPaid(env: Env, orderId: string, chargeId: string, paidAmount?: number) {
  // Every successful charge is recorded once (provider + reference unique); repeats are logged as duplicates.
  const ord = await env.DB.prepare(`SELECT total, pay_method FROM orders WHERE id = ?`).bind(orderId).first<{ total: number; pay_method: string }>();
  if (!ord) return;
  const provider: Provider = chargeId.startsWith("demo_") ? "demo" : (`telegram_${ord.pay_method}` as Provider);
  await recordPayment(env, orderId, provider, chargeId, paidAmount ?? ord.total);
  const r = await env.DB.prepare(`UPDATE orders SET status = 'paid', tg_charge_id = ?, paid_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND status = 'awaiting_payment'`)
    .bind(chargeId, orderId).run();
  if (!r.meta.changes) return; // already processed (Telegram can retry a webhook)
  await recordSplits(env, orderId);
  const o = await orderContext(env, orderId);
  if (!o) return;
  const lang = pick(o.lang);
  if (env.DEMO_PAYMENTS === "1") {
    // Demo flow: the QR opens the fridge right away (the cakes are already inside).
    await sendMessage(env, o.user_tg_id, fill(T.paidQr[lang], { id: o.id, code: (await credentialFor(env, o.id, o.point_id)).pin ?? "—", point: esc(json<L10n>(o.point_name, { uz: "", ru: "", en: "" })[lang]) }),
      [[{ text: T.qrBtn[lang], web_app: { url: `${env.SITE_ORIGIN}/app/?s=orders` } }]]);
  } else {
    await sendMessage(env, o.user_tg_id, fill(T.paid[lang], { id: o.id }));
  }

  const { results } = await env.DB.prepare(
    `SELECT i.supplier_id, i.variant, i.qty, i.price, i.name, s.owner_tg_id, ou.lang AS owner_lang FROM order_items i
     JOIN suppliers s ON s.id = i.supplier_id LEFT JOIN users ou ON ou.tg_id = s.owner_tg_id WHERE i.order_id = ?`,
  ).bind(orderId).all<{ supplier_id: string; variant: string; qty: number; price: number; name: string; owner_tg_id: number | null; owner_lang: string | null }>();

  const bySupplier = new Map<string, typeof results>();
  for (const r of results) bySupplier.set(r.supplier_id, [...(bySupplier.get(r.supplier_id) ?? []), r]);
  for (const [sid, lines] of bySupplier) {
    const owner = lines[0].owner_tg_id;
    if (!owner) continue; // demo suppliers without a Telegram owner
    const sl = pick(lines[0].owner_lang ?? "uz");
    const text = fill(T.newOrder[sl], {
      id: o.id,
      day: o.pickup_date ? `\n📅 ${sl === "ru" ? "Забрать" : "Olib ketish kuni"}: <b>${o.pickup_date.split("-").reverse().join(".")}</b>` : "",
      point: esc(json<L10n>(o.point_name, { uz: "", ru: "", en: "" })[sl]),
      lines: lines.map((l) => `• ${esc(json<L10n>(l.name, { uz: "", ru: "", en: "" })[sl])} × ${l.variant === "kg" ? `${l.qty * 100} g` : `${l.qty}${l.variant === "portion" ? (sl === "ru" ? " порц." : " porsiya") : ""}`}`).join("\n"),
      total: fmtSum(lines.reduce((a, l) => a + l.price * l.qty, 0)),
    });
    await sendMessage(env, owner, text, [[
      { text: T.accept[sl], callback_data: `acc:${o.id}:${sid}` },
      { text: T.reject[sl], callback_data: `rej:${o.id}:${sid}` },
    ], [{ text: T.readyBtn[sl], callback_data: `rdy:${o.id}:${sid}` }]]);
  }
  await checkLowStock(env, orderId); // tell suppliers if this order left their fridge low
}

/**
 * A supplier updates its part of an order. When every remaining part is ready, the order becomes
 * ready and the customer gets the pickup code. Returns false if the order isn't in a workable state.
 */
export async function setSupplierStatus(env: Env, orderId: string, supplierId: string, status: SupplierStatus): Promise<boolean> {
  const o = await orderContext(env, orderId);
  if (!o || !["paid", "preparing", "ready"].includes(o.status)) return false;
  const r = await env.DB.prepare(`UPDATE order_items SET supplier_status = ? WHERE order_id = ? AND supplier_id = ?`).bind(status, orderId, supplierId).run();
  if (!r.meta.changes) return false;
  const stamp = status === "accepted" ? "accepted_at" : status === "ready" ? "ready_at" : status === "rejected" ? "rejected_at" : null;
  await env.DB.prepare(`UPDATE order_suborders SET status = ?, ${stamp ? `${stamp} = COALESCE(${stamp}, datetime('now')),` : ""} updated_at = datetime('now') WHERE order_id = ? AND supplier_id = ?`)
    .bind(status, orderId, supplierId).run();

  const lang = pick(o.lang);
  if (status === "rejected") {
    // That supplier's part won't be delivered: cancel its share and the fees taken from it (to be refunded).
    await env.DB.prepare(`UPDATE order_splits SET status = 'cancelled' WHERE order_id = ? AND supplier_id = ? AND status = 'pending'`).bind(orderId, supplierId).run();
    await sendMessage(env, o.user_tg_id, fill(T.rejected[lang], { id: o.id }));
    return true;
  }
  const { results } = await env.DB.prepare(`SELECT supplier_status FROM order_items WHERE order_id = ?`).bind(orderId).all<{ supplier_status: string }>();
  const live = results.filter((x) => x.supplier_status !== "rejected");
  const allReady = live.length > 0 && live.every((x) => x.supplier_status === "ready" || x.supplier_status === "handed_over");
  // "ready" for the customer means "in the fridge": that's set when staff load it (locker.ts). Here the order is
  // only "preparing"; the customer hears when a supplier starts and when everything is prepared.
  if (o.status === "paid") await env.DB.prepare(`UPDATE orders SET status = 'preparing', updated_at = datetime('now') WHERE id = ? AND status = 'paid'`).bind(orderId).run();
  const point = esc(json<L10n>(o.point_name, { uz: "", ru: "", en: "" })[lang]);
  if (status === "accepted" && o.status === "paid") await sendMessage(env, o.user_tg_id, fill(T.accepted[lang], { id: o.id }));
  if (allReady && (status === "ready" || status === "handed_over")) await sendMessage(env, o.user_tg_id, fill(T.prepared[lang], { id: o.id, point }));
  return true;
}
