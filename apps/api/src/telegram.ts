// Minimal Telegram Bot API client.
import type { Env } from "./env";

export type InlineButton = { text: string; callback_data?: string; url?: string; web_app?: { url: string } };

export async function tg<T = unknown>(env: Env, method: string, body: Record<string, unknown>): Promise<T | null> {
  if (env.TG_DRY_RUN === "1") {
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

export const sendMessage = (env: Env, chatId: number, text: string, buttons?: InlineButton[][]) =>
  tg(env, "sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
  });

/** HTML-escape user/content text for parse_mode=HTML. */
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const fmtSum = (n: number) => n.toLocaleString("ru-RU").replace(/\s/g, " ") + " so'm";
