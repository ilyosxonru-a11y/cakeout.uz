// Order lifecycle shared by the website API and the bot.
import { testPlay, type Env } from "./env";
import { markDelivered, recheckOrder, syncOrder, tellReady } from "./doors";
import { bakeryChats } from "./staff";
import { fmtSum, nameIn, sendMessage, type InlineButton } from "./telegram";
import { splitPart, type Fees } from "./money";
import { checkLowStock } from "./lowstock";
import { credentialFor } from "./security";
import { recordPayment, type Provider } from "./payments";

export type SupplierStatus = "accepted" | "ready" | "handed_over" | "rejected";

const T = {
  paid: { uz: "✅ To'lov qabul qilindi! Buyurtma #{id} tayyorlanmoqda. Tayyor bo'lganda olish kodini yuboramiz.", ru: "✅ Оплата получена! Заказ #{id} готовится. Когда он будет готов, пришлём код получения." },
  paidQr: { uz: "✅ To'lov qabul qilindi! Buyurtma #{id}\n📍 {point}\n\nQR kodingiz tayyor — uni muzlatgichdagi o'quvchiga ko'rsating, eshik o'zi ochiladi. 🔑 Zaxira kod: <b>{code}</b>", ru: "✅ Оплата получена! Заказ #{id}\n📍 {point}\n\nВаш QR-код готов — покажите его считывателю на холодильнике, дверь откроется сама. 🔑 Запасной код: <b>{code}</b>" },
  paidPart: { uz: "✅ To'lov qabul qilindi! Buyurtma #{id}\n📍 {point}, eshik <b>{cell}</b>\n\nBir qismi muzlatgichda: hoziroq olishingiz mumkin. Kod: <b>{code}</b>. Qolgani tayyor bo'lganda yozamiz, kod o'zgarmaydi.", ru: "✅ Оплата получена! Заказ #{id}\n📍 {point}, дверца <b>{cell}</b>\n\nЧасть заказа уже в холодильнике: можно забрать сейчас. Код: <b>{code}</b>. Об остальном напишем, код не изменится." },
  sold: { uz: "💰 Muzlatgichdan sotildi\n📍 {point}\n\n{lines}\n\n<b>{total}</b>", ru: "💰 Продано из холодильника\n📍 {point}\n\n{lines}\n\n<b>{total}</b>" },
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

type Line = { variant: string; qty: number; price: number; name: string };
const sum = (ls: Line[]) => ls.reduce((a, l) => a + l.price * l.qty, 0);
export const lineText = (ls: Line[], lg: "uz" | "ru") =>
  ls.map((l) => `• ${nameIn(l.name, lg)} × ${l.variant === "kg" ? `${l.qty * 100} g` : `${l.qty}${l.variant === "portion" ? (lg === "ru" ? " порц." : " porsiya") : ""}`}`).join("\n");
/** Accept / refuse / ready, under every message about an order that needs work. */
export const orderButtons = (orderId: string, supplierId: string, lg: "uz" | "ru"): InlineButton[][] => [[
  { text: T.accept[lg], callback_data: `acc:${orderId}:${supplierId}` },
  { text: T.reject[lg], callback_data: `rej:${orderId}:${supplierId}` },
], [{ text: T.readyBtn[lg], callback_data: `rdy:${orderId}:${supplierId}` }]];

async function orderContext(env: Env, orderId: string) {
  return env.DB.prepare(
    `SELECT o.*, u.lang, p.name AS point_name FROM orders o JOIN users u ON u.tg_id = o.user_tg_id JOIN points p ON p.id = o.point_id WHERE o.id = ?`,
  ).bind(orderId).first<{ id: string; user_tg_id: number; point_id: string; status: string; total: number; cell: string | null; lang: string; point_name: string; pickup_date: string | null; due_date: string | null }>();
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
  await markDelivered(env, orderId); // what was bought from a door is already there
  const ready = await syncOrder(env, orderId);
  const o = await orderContext(env, orderId);
  if (!o) return;
  const lang = pick(o.lang), pointName = (l: "uz" | "ru") => nameIn(o.point_name, l, o.point_id);
  if (ready) await tellReady(env, orderId);
  else if (o.cell || (env.DEMO_PAYMENTS === "1" && !testPlay(env))) {
    // Something can be collected right away: a part that is in the fridge, or (demo flow) everything.
    await sendMessage(env, o.user_tg_id, fill(T[o.cell ? "paidPart" : "paidQr"][lang], { id: o.id, cell: o.cell ?? "", code: (await credentialFor(env, o.id, o.point_id)).pin ?? "—", point: pointName(lang) }),
      [[{ text: T.qrBtn[lang], web_app: { url: `${env.SITE_ORIGIN}/app/?s=orders` } }]]);
  } else {
    await sendMessage(env, o.user_tg_id, fill(T.paid[lang], { id: o.id }));
  }

  const { results } = await env.DB.prepare(`SELECT supplier_id, variant, qty, price, name, from_door FROM order_items WHERE order_id = ?`)
    .bind(orderId).all<Line & { supplier_id: string; from_door: number }>();
  for (const sid of new Set(results.map((r) => r.supplier_id))) {
    const work = results.filter((l) => l.supplier_id === sid && !l.from_door), sold = results.filter((l) => l.supplier_id === sid && l.from_door);
    for (const chat of await bakeryChats(env, sid)) { // none for sample bakeries without a Telegram owner
      const sl = chat.lang;
      if (!work.length) { // nothing to do: it was bought from the fridge
        await sendMessage(env, chat.id, fill(T.sold[sl], { point: pointName(sl), lines: lineText(sold, sl), total: fmtSum(sum(sold)) }));
        continue;
      }
      await sendMessage(env, chat.id, fill(T.newOrder[sl], {
        id: o.id,
        day: o.due_date ? `\n📅 ${sl === "ru" ? "В холодильник до" : "Muzlatgichda bo'lsin"}: <b>${o.due_date.split("-").reverse().join(".")}, 10:00</b>` : "",
        point: pointName(sl), lines: lineText(work, sl), total: fmtSum(sum(work)),
      }), orderButtons(o.id, sid, sl));
    }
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
  // Lines that are already behind a door are done; this is about the rest.
  const r = await env.DB.prepare(`UPDATE order_items SET supplier_status = ? WHERE order_id = ? AND supplier_id = ? AND NOT EXISTS
    (SELECT 1 FROM door_items d WHERE d.order_id = order_items.order_id AND d.product_id = order_items.product_id AND d.variant = order_items.variant AND d.status IN ('held', 'opened', 'collected'))`)
    .bind(status, orderId, supplierId).run();
  if (!r.meta.changes) return false;
  const delivered = await env.DB.prepare(`SELECT 1 FROM order_items WHERE order_id = ? AND supplier_id = ? AND supplier_status = 'handed_over'`).bind(orderId, supplierId).first();
  const stamp = status === "accepted" ? "accepted_at" : status === "ready" ? "ready_at" : status === "rejected" ? "rejected_at" : null;
  await env.DB.prepare(`UPDATE order_suborders SET status = ?, ${stamp ? `${stamp} = COALESCE(${stamp}, datetime('now')),` : ""} updated_at = datetime('now') WHERE order_id = ? AND supplier_id = ?`)
    .bind(status === "rejected" && delivered ? "handed_over" : status, orderId, supplierId).run();

  const lang = pick(o.lang);
  if (status === "rejected") {
    // That supplier's part won't be delivered: cancel its share and the fees taken from it (to be refunded).
    // If part of it is already in the fridge, the refund (refunds.ts) takes back only the refused lines.
    if (!delivered) await env.DB.prepare(`UPDATE order_splits SET status = 'cancelled' WHERE order_id = ? AND supplier_id = ? AND status = 'pending'`).bind(orderId, supplierId).run();
    await sendMessage(env, o.user_tg_id, fill(T.rejected[lang], { id: o.id }));
    await recheckOrder(env, orderId); // everything else may already be in the fridge
    return true;
  }
  const { results } = await env.DB.prepare(`SELECT supplier_status FROM order_items WHERE order_id = ?`).bind(orderId).all<{ supplier_status: string }>();
  const live = results.filter((x) => x.supplier_status !== "rejected");
  const allReady = live.length > 0 && live.every((x) => x.supplier_status === "ready" || x.supplier_status === "handed_over");
  // "ready" for the customer means "in the fridge": that's set when staff load it (locker.ts). Here the order is
  // only "preparing"; the customer hears when a supplier starts and when everything is prepared.
  if (o.status === "paid") await env.DB.prepare(`UPDATE orders SET status = 'preparing', updated_at = datetime('now') WHERE id = ? AND status = 'paid'`).bind(orderId).run();
  const point = nameIn(o.point_name, lang);
  if (status === "accepted" && o.status === "paid") await sendMessage(env, o.user_tg_id, fill(T.accepted[lang], { id: o.id }));
  if (allReady && (status === "ready" || status === "handed_over")) await sendMessage(env, o.user_tg_id, fill(T.prepared[lang], { id: o.id, point }));
  return true;
}
