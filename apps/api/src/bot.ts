// Telegram webhook: /start (+ deep links), Telegram Payments (Click / Payme / Uzum), supplier buttons.
import { confirmLogin, loginChoices } from "./applogin";
import { isAdminId, isTestSite, type Env } from "./env";
import { paymentEvent } from "./payments";
import { holdExpired } from "./providers";
import { bakeryChats, claimStaff } from "./staff";
import { onPaid, setSupplierStatus, type SupplierStatus } from "./orders";
import { esc, fmtSum, plainName, sendMessage, tg } from "./telegram";
import { claimOwner } from "./owners";
import { decideReview } from "./review";

type TgFrom = { id: number; first_name: string; last_name?: string; username?: string; language_code?: string };
type Update = {
  message?: { chat: { id: number; type: string }; from?: TgFrom; text?: string; successful_payment?: { invoice_payload: string; total_amount: number; currency: string; telegram_payment_charge_id: string } };
  callback_query?: { id: string; from: TgFrom; data?: string; message?: { chat: { id: number }; message_id: number } };
  pre_checkout_query?: { id: string; from: TgFrom; invoice_payload: string; total_amount: number; currency: string };
};

const L = {
  welcome: {
    uz: "🍰 <b>CakeOut</b>ga xush kelibsiz!\n\nTortlar, shirinliklar va pechenyelarga buyurtma bering, Click, Payme yoki Uzum orqali to'lang va yaqiningizdagi avtomatdan kod bilan olib keting.",
    ru: "🍰 Добро пожаловать в <b>CakeOut</b>!\n\nЗаказывайте торты, сладости и печенье, оплачивайте через Click, Payme или Uzum и забирайте по коду в ближайшем постамате.",
  },
  open: { uz: "🍰 Buyurtma berish", ru: "🍰 Сделать заказ" },
  noOrder: { uz: "Buyurtma topilmadi yoki allaqachon to'langan.", ru: "Заказ не найден или уже оплачен." },
  noPay: {
    uz: "💳 {method} orqali to'lov hali ulanmagan. Tez orada ishga tushadi — buyurtmangiz #{id} saqlandi.",
    ru: "💳 Оплата через {method} ещё не подключена. Скоро заработает — ваш заказ #{id} сохранён.",
  },
  invoiceTitle: { uz: "CakeOut buyurtma #{id}", ru: "Заказ CakeOut #{id}" },
  invoiceDesc: { uz: "{n} ta mahsulot · olish punkti: {point}", ru: "{n} товаров · пункт выдачи: {point}" },
  checkoutFail: { uz: "Buyurtma o'zgargan yoki muddati o'tgan. Iltimos, saytdan qaytadan buyurtma bering.", ru: "Заказ изменился или устарел. Пожалуйста, оформите заново на сайте." },
  done: { uz: "Bajarildi ✓", ru: "Готово ✓" },
  partner: {
    uz: "🧁 <b>CakeOut hamkor ilovasi</b>\n\nBuyurtmalar, menyu, muzlatkichda joy band qilish, daromad va yordam — hammasi bir joyda.",
    ru: "🧁 <b>Приложение партнёра CakeOut</b>\n\nЗаказы, меню, бронь места в холодильнике, доход и помощь — всё в одном месте.",
  },
  partnerBtn: { uz: "🧁 Hamkor ilovasi", ru: "🧁 Приложение партнёра" },
  help: {
    uz: "ℹ️ <b>Yordam</b>\n\n• Buyurtma berish — «🍰 Buyurtma berish» tugmasi\n• Hamkorlar uchun — /partner\n• Savollar — guruhimizga yozing yoki shu yerga xabar qoldiring.",
    ru: "ℹ️ <b>Помощь</b>\n\n• Заказать — кнопка «🍰 Сделать заказ»\n• Для партнёров — /partner\n• Вопросы — пишите в нашу группу или оставьте сообщение здесь.",
  },
  notYours: { uz: "Bu buyurtma sizga tegishli emas.", ru: "Этот заказ не ваш." },
  ownerLinked: {
    uz: "🧊 Siz <b>{point}</b> muzlatkichining egasi sifatida ulandingiz!\n\nBalans, oylik daromad va bronlarni kuzatish uchun ilovani oching.",
    ru: "🧊 Вы подключены как владелец холодильника <b>{point}</b>!\n\nОткройте приложение, чтобы видеть баланс, месячный доход и брони.",
  },
  loginAsk: {
    uz: "🔐 <b>CakeOut ilovasiga kirish</b>\n\nIlovada ko'rinayotgan raqamni tanlang.\n\nAgar ilovaga o'zingiz kirmayotgan bo'lsangiz yoki havolani boshqa odam yuborgan bo'lsa — «Bekor qilish»ni bosing.",
    ru: "🔐 <b>Вход в приложение CakeOut</b>\n\nВыберите число, которое показывает приложение.\n\nЕсли вы не входите сейчас в приложение или ссылку прислал кто-то другой — нажмите «Отмена».",
  },
  loginCancel: { uz: "Bekor qilish", ru: "Отмена" },
  loginOk: { uz: "✅ Tayyor! CakeOut ilovasiga qayting.", ru: "✅ Готово! Вернитесь в приложение CakeOut." },
  loginNo: { uz: "Kirish bekor qilindi yoki muddati o'tgan. Ilovada qaytadan urinib ko'ring.", ru: "Вход отменён или истёк. Попробуйте ещё раз в приложении." },
  ownerBad: { uz: "Taklif havolasi eskirgan yoki allaqachon ishlatilgan. Admin'dan yangisini so'rang.", ru: "Ссылка-приглашение устарела или уже использована. Попросите новую у администратора." },
  ownerBtn: { uz: "🧊 Ega kabineti", ru: "🧊 Кабинет владельца" },
  ownerInfo: { uz: "🧊 <b>Muzlatkich egasi kabineti</b>\n\nBalans, oylik daromad va muzlatkich bandligi.", ru: "🧊 <b>Кабинет владельца холодильника</b>\n\nБаланс, месячный доход и загрузка холодильника." },
} as const;
const lang = (f?: TgFrom) => (f?.language_code === "ru" ? "ru" : "uz");
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
const METHOD_NAME = { click: "Click", payme: "Payme", uzum: "Uzum" } as const;

function paymentToken(env: Env, method: string) {
  return method === "click" ? env.PAYMENT_TOKEN_CLICK : method === "payme" ? env.PAYMENT_TOKEN_PAYME : method === "uzum" ? env.PAYMENT_TOKEN_UZUM : undefined;
}

async function upsertUser(env: Env, f: TgFrom) {
  const role = isAdminId(env, f.id) ? "admin" : null;
  await env.DB.prepare(
    `INSERT INTO users (tg_id, first_name, last_name, username, lang, role) VALUES (?, ?, ?, ?, ?, COALESCE(?, 'customer'))
     ON CONFLICT(tg_id) DO UPDATE SET first_name = excluded.first_name, last_name = excluded.last_name, username = excluded.username,
       role = CASE WHEN ? IS NOT NULL THEN 'admin' ELSE users.role END`,
  ).bind(f.id, f.first_name, f.last_name ?? null, f.username ?? null, lang(f), role, role).run();
}

export async function handleUpdate(env: Env, u: Update) {
  // ── Payment pre-check: confirm the order still exists, is unpaid and the amount matches ──
  if (u.pre_checkout_query) {
    const q = u.pre_checkout_query;
    const o = await env.DB.prepare(`SELECT total, status, user_tg_id, created_at FROM orders WHERE id = ?`).bind(q.invoice_payload).first<{ total: number; status: string; user_tg_id: number; created_at: string }>();
    const ok = !!o && o.status === "awaiting_payment" && !holdExpired(o.created_at) && o.user_tg_id === q.from.id && q.currency === "UZS" && q.total_amount === o.total * 100;
    await tg(env, "answerPreCheckoutQuery", ok ? { pre_checkout_query_id: q.id, ok: true } : { pre_checkout_query_id: q.id, ok: false, error_message: L.checkoutFail[lang(q.from)] });
    await paymentEvent(env, { orderId: o ? q.invoice_payload : null, provider: "telegram", type: ok ? "precheckout_ok" : "precheckout_declined", amount: Math.round(q.total_amount / 100), payload: { currency: q.currency, from: q.from.id, status: o?.status ?? "missing" } });
    return;
  }

  // ── Admin approve / reject buttons on product review messages ──
  if (u.callback_query?.data?.startsWith("rv:")) {
    const cq = u.callback_query;
    const [, act, productId] = cq.data!.split(":");
    if (!isAdminId(env, cq.from.id)) {
      await tg(env, "answerCallbackQuery", { callback_query_id: cq.id, text: L.notYours[lang(cq.from)], show_alert: true });
      return;
    }
    const ok = await decideReview(env, productId, act === "a", act === "r" ? "Ko'rib chiqildi: talablarga mos emas / Не соответствует требованиям" : "");
    await tg(env, "answerCallbackQuery", { callback_query_id: cq.id, text: ok ? (act === "a" ? "✅" : "✖️") + " " + L.done[lang(cq.from)] : "—" });
    if (ok && cq.message) await tg(env, "editMessageReplyMarkup", { chat_id: cq.message.chat.id, message_id: cq.message.message_id, reply_markup: { inline_keyboard: [[{ text: act === "a" ? "✅ Tasdiqlandi / Одобрено" : "✖️ Rad etildi / Отклонено", callback_data: "rv:done" }]] } });
    return;
  }

  // ── Sign-in to the Android app: the person taps the number shown in the app ──
  if (u.callback_query?.data?.startsWith("lg:")) {
    const cq = u.callback_query;
    const [, code, number] = cq.data!.split(":");
    await upsertUser(env, cq.from);
    const ok = await confirmLogin(env, code, Number(number), cq.from.id);
    const text = L[ok ? "loginOk" : "loginNo"][lang(cq.from)];
    await tg(env, "answerCallbackQuery", { callback_query_id: cq.id });
    if (cq.message) await tg(env, "editMessageText", { chat_id: cq.message.chat.id, message_id: cq.message.message_id, text });
    return;
  }

  // ── Supplier buttons on new-order messages ──
  if (u.callback_query?.data) {
    const cq = u.callback_query;
    const [act, orderId, supplierId] = cq.data!.split(":");
    const map: Record<string, SupplierStatus> = { acc: "accepted", rej: "rejected", rdy: "ready" };
    if (!map[act] || !(await bakeryChats(env, supplierId ?? "")).some((p) => p.id === cq.from.id)) { // the owner or staff of that bakery
      await tg(env, "answerCallbackQuery", { callback_query_id: cq.id, text: L.notYours[lang(cq.from)], show_alert: true });
      return;
    }
    await setSupplierStatus(env, orderId, supplierId, map[act]);
    await tg(env, "answerCallbackQuery", { callback_query_id: cq.id, text: L.done[lang(cq.from)] });
    return;
  }

  const m = u.message;
  if (!m?.from || m.chat.type !== "private") return;
  await upsertUser(env, m.from);
  const lg = lang(m.from);

  // ── Successful payment ──
  if (m.successful_payment) {
    const sp = m.successful_payment;
    await onPaid(env, sp.invoice_payload, sp.telegram_payment_charge_id, Math.round(sp.total_amount / 100));
    return;
  }

  // ── /start and deep links (t.me/CakeOutUzBot?start=pay_<orderId>) ──
  if (m.text?.startsWith("/start")) {
    const payload = m.text.split(" ")[1] ?? "";
    const login = payload.match(/^login_([0-9a-f]{24})$/);
    if (login) {
      const numbers = await loginChoices(env, login[1]);
      await sendMessage(env, m.chat.id, numbers ? L.loginAsk[lg] : L.loginNo[lg], numbers
        ? [numbers.map((n) => ({ text: String(n), callback_data: `lg:${login[1]}:${n}` })), [{ text: L.loginCancel[lg], callback_data: `lg:${login[1]}:0` }]] : undefined);
      return;
    }
    const own = payload.match(/^own_([a-z0-9]{10,32})$/);
    if (own) {
      const p = await claimOwner(env, own[1], { id: m.from.id, first_name: m.from.first_name });
      if (!p) { await sendMessage(env, m.chat.id, L.ownerBad[lg]); return; }
      await sendMessage(env, m.chat.id, fill(L.ownerLinked[lg], { point: esc(p.name[lg] ?? p.name.uz ?? p.id) }), [[{ text: L.ownerBtn[lg], web_app: { url: `${env.SITE_ORIGIN}/owner/` } }]]);
      await tg(env, "setChatMenuButton", { chat_id: m.chat.id, menu_button: { type: "web_app", text: "🧊 Kabinet", web_app: { url: `${env.SITE_ORIGIN}/owner/` } } });
      return;
    }
    const staff = payload.match(/^staff_([0-9a-f]{18})$/);
    if (staff) {
      await env.DB.prepare(`INSERT OR IGNORE INTO users (tg_id, first_name, username, lang) VALUES (?, ?, ?, ?)`).bind(m.from.id, m.from.first_name, m.from.username ?? null, lg).run();
      const r = await claimStaff(env, m.from.id, staff[1]);
      await sendMessage(env, m.chat.id, "error" in r ? (lg === "ru" ? "Приглашение недействительно или уже использовано." : "Taklif yaroqsiz yoki allaqachon ishlatilgan.")
        : (lg === "ru" ? "✅ Вы добавлены как сотрудник кондитерской. Заказы и холодильники — в приложении партнёра." : "✅ Siz qandolatchining xodimi sifatida qo'shildingiz. Buyurtmalar va muzlatgichlar — hamkor ilovasida."),
        "error" in r ? undefined : [[{ text: lg === "ru" ? "🧁 Приложение партнёра" : "🧁 Hamkor ilovasi", web_app: { url: `${env.SITE_ORIGIN}/partner/` } }]]);
      return;
    }
    const pay = payload.match(/^pay_([A-Z0-9]{8})$/);
    if (pay) {
      const o = await env.DB.prepare(
        `SELECT o.id, o.total, o.pay_method, o.user_tg_id, o.status, p.name AS point_name, (SELECT SUM(qty) FROM order_items WHERE order_id = o.id) AS n
         FROM orders o JOIN points p ON p.id = o.point_id WHERE o.id = ?`,
      ).bind(pay[1]).first<{ id: string; total: number; pay_method: string; user_tg_id: number; status: string; point_name: string; n: number }>();
      if (!o || o.status !== "awaiting_payment" || o.user_tg_id !== m.from.id) {
        await sendMessage(env, m.chat.id, L.noOrder[lg]);
        return;
      }
      const token = paymentToken(env, o.pay_method);
      if (!token) {
        await sendMessage(env, m.chat.id, fill(L.noPay[lg], { method: METHOD_NAME[o.pay_method as keyof typeof METHOD_NAME], id: o.id }));
        return;
      }
      const point = plainName(o.point_name, lg);
      await tg(env, "sendInvoice", {
        chat_id: m.chat.id,
        title: fill(L.invoiceTitle[lg], { id: o.id }),
        description: fill(L.invoiceDesc[lg], { n: o.n, point }),
        payload: o.id,
        provider_token: token,
        currency: "UZS",
        prices: [{ label: `#${o.id}`, amount: o.total * 100 }], // UZS has 2 decimal places in Telegram (tiyin)
      });
      return;
    }
    await sendMessage(env, m.chat.id, L.welcome[lg], [
      [{ text: L.open[lg], web_app: { url: `${env.SITE_ORIGIN}/app/` } }],
      ...(isTestSite(env) ? [[{ text: L.partnerBtn[lg], web_app: { url: `${env.SITE_ORIGIN}/partner/` } }]] : []), // testers try both apps
    ]);
    return;
  }

  // Partner Mini App: anyone can open it (it shows the application form to non-partners).
  if (m.text === "/partner") {
    await sendMessage(env, m.chat.id, L.partner[lg], [[{ text: L.partnerBtn[lg], web_app: { url: `${env.SITE_ORIGIN}/partner/` } }]]);
    return;
  }
  if (m.text === "/owner") {
    await sendMessage(env, m.chat.id, L.ownerInfo[lg], [[{ text: L.ownerBtn[lg], web_app: { url: `${env.SITE_ORIGIN}/owner/` } }]]);
    return;
  }
  if (m.text === "/help") {
    await sendMessage(env, m.chat.id, L.help[lg], [[{ text: L.open[lg], web_app: { url: `${env.SITE_ORIGIN}/app/` } }], [{ text: L.partnerBtn[lg], web_app: { url: `${env.SITE_ORIGIN}/partner/` } }]]);
    return;
  }
}

/**
 * Points the bot at this server and fills in its command menu. Refuses when the token is of another bot than BOT_USERNAME:
 * a mixed-up token must never move the live bot to the test site.
 */
export async function connectBot(env: Env, url: string): Promise<{ ok: boolean; url: string; bot?: string; error?: string }> {
  const me = await tg<{ username: string }>(env, "getMe", {});
  if (me && me.username.toLowerCase() !== env.BOT_USERNAME.toLowerCase()) return { ok: false, url, bot: me.username, error: "wrong_bot" };
  const r = await tg(env, "setWebhook", { url, secret_token: env.WEBHOOK_SECRET, allowed_updates: ["message", "callback_query", "pre_checkout_query"] });
  // Command menu in the bot (Uzbek by default, Russian for people whose Telegram is in Russian).
  await tg(env, "setMyCommands", { commands: [
    { command: "start", description: "Bosh menyu" }, { command: "partner", description: "Hamkor ilovasi (qandolatchilar uchun)" }, { command: "owner", description: "Muzlatkich egasi kabineti" }, { command: "help", description: "Yordam" },
  ] });
  await tg(env, "setMyCommands", { language_code: "ru", commands: [
    { command: "start", description: "Главное меню" }, { command: "partner", description: "Приложение партнёра (для кондитеров)" }, { command: "owner", description: "Кабинет владельца холодильника" }, { command: "help", description: "Помощь" },
  ] });
  // The live bot's menu button is set in @BotFather; the test bot gets it here.
  if (isTestSite(env)) await tg(env, "setChatMenuButton", { menu_button: { type: "web_app", text: "CakeOut", web_app: { url: `${env.SITE_ORIGIN}/app/` } } });
  return { ok: r !== null || env.TG_DRY_RUN === "1", url, bot: me?.username };
}

/** Short summary line used by admin notifications. */
export const orderLine = (id: string, total: number) => `#${esc(id)} · ${fmtSum(total)}`;
