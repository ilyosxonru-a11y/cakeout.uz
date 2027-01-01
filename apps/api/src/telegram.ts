// Minimal Telegram Bot API client.
import { json, type Env } from "./env";

export type InlineButton = { text: string; callback_data?: string; url?: string; web_app?: { url: string } };

export async function tg<T = unknown>(env: Env, method: string, body: Record<string, unknown>): Promise<T | null> {
  if (env.TG_DRY_RUN === "1" || !env.BOT_TOKEN) { // the test site has no token until its own bot is connected
    console.log(`[tg dry-run] ${method}`, JSON.stringify(body));
    return null;
  }
  const res = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as { ok: boolean; result?: T; description?: string };
  if (!data.ok) console.error(`[tg] ${method} failed: ${data.description}`);
  return data.ok ? (data.result ?? null) : null;
}

/** Made-up people on the test site (guests, sample customers) have no Telegram. */
const MADE_UP = 9_000_000_000_000;
export const sendMessage = async (env: Env, chatId: number, text: string, buttons?: InlineButton[][]) =>
  chatId >= MADE_UP ? null : tg(env, "sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
  });

/** HTML-escape user/content text for parse_mode=HTML. */
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** A stored name (cake, fridge) in the reader's language. Bakers may fill in one language only: then that one is shown. */
export const plainName = (stored: string | null | undefined, lg: "uz" | "ru", or = "") => {
  const n = json<{ uz?: string; ru?: string; en?: string }>(stored, {});
  return n[lg] || n.uz || n.ru || n.en || or;
};
/** The same, ready to stand in a message. */
export const nameIn = (stored: string | null | undefined, lg: "uz" | "ru", or = "") => esc(plainName(stored, lg, or));

export const fmtSum = (n: number) => n.toLocaleString("ru-RU").replace(/\s/g, " ") + " so'm";
