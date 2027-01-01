// Telegram setup for CakeOut. Buttons for an account that isn't `live` show a "coming soon"
// toast instead of opening a dead link.
// Channel and group are private for now (invite links). To make them public: in Telegram open
// the chat → Edit → Channel/Group type → Public → set the username, then put it in `username`.
export const TG = {
  bot: { username: process.env.NEXT_PUBLIC_BOT_USERNAME || "CakeOutUzBot", live: true }, // Login Widget (domain cakeout.uz) + menu button opens the site. The test site is built with its own bot's name.
  channel: { username: "", invite: "https://t.me/+1aYi7GnKnIFhNmU1", title: "CakeOut", live: true },
  group: { username: "", invite: "https://t.me/+bqhqeOG81WAwZmFl", title: "CakeOut — Chat", live: true },
  // Orders/payments need the Phase 1 backend (bot server + Click/Payme/Uzum via Telegram Payments).
};

/** "@username" when public, otherwise the chat title. */
export const tgLabel = (target: "bot" | "channel" | "group") => {
  const a = TG[target];
  return a.username ? `@${a.username}` : (a as { title: string }).title;
};

export type TgTarget = "bot" | "channel" | "group" | "miniapp";

/** A t.me link. `start` must be ≤ 64 chars of [A-Za-z0-9_-] (Telegram deep-link rule). */
export function tgUrl(target: TgTarget, start?: string): string {
  const q = start ? `?start${target === "miniapp" ? "app" : ""}=${start.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64)}` : "";
  // The bot's menu button opens cakeout.uz as the Mini App, so the Mini App link is the bot chat.
  if (target === "miniapp") return `https://t.me/${TG.bot.username}`;
  if (target === "bot") return `https://t.me/${TG.bot.username}${q}`;
  const a = TG[target];
  return a.username ? `https://t.me/${a.username}` : a.invite;
}

export const tgLive = (target: TgTarget) => (target === "miniapp" ? TG.bot.live : TG[target].live);

export type TgUser = { id: number; first_name: string; last_name?: string; username?: string; photo_url?: string; role?: "customer" | "provider" | "admin"; owner?: boolean; staff?: boolean };

type WebApp = {
  initData: string;
  initDataUnsafe: { user?: TgUser };
  ready: () => void;
  expand: () => void;
  openTelegramLink: (url: string) => void;
  openLink?: (url: string) => void;
};
declare global {
  interface Window {
    Telegram?: { WebApp?: WebApp };
    onTelegramAuth?: (u: TgUser) => void;
  }
}

/** Opened inside the Telegram Mini App? Telegram passes tgWebAppData in the URL hash on launch. */
export const inMiniApp = () => typeof window !== "undefined" && /tgWebAppData=/.test(window.location.hash + window.location.search);

/**
 * Inside the Mini App, load Telegram's script and return the signed-in Telegram user.
 * NOTE: initDataUnsafe is for display only; the Phase 1 backend must verify initData's hash
 * with the bot token before trusting it for orders or payments.
 */
export function miniAppUser(): Promise<{ user: TgUser; initData: string } | null> {
  if (!inMiniApp()) return Promise.resolve(null);
  return new Promise((resolve) => {
    const done = () => {
      const wa = window.Telegram?.WebApp;
      wa?.ready();
      wa?.expand();
      const user = wa?.initDataUnsafe?.user;
      resolve(user ? { user, initData: wa!.initData } : null);
    };
    if (window.Telegram?.WebApp) return done();
    const s = document.createElement("script");
    s.src = "https://telegram.org/js/telegram-web-app.js";
    s.onload = done;
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
  });
}

/** Open a link: inside the Mini App use Telegram's own navigation (t.me) or the phone's browser (the rest), otherwise a new tab. */
export function openTelegram(url: string) {
  const wa = window.Telegram?.WebApp;
  if (inMiniApp() && wa) { if (/^https:\/\/t\.me\//.test(url) || !wa.openLink) wa.openTelegramLink(url); else wa.openLink(url); }
  else window.open(url, "_blank", "noopener");
}
