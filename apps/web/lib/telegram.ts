// Telegram setup for CakeOut. Flip `live` to true for each account once it exists;
// until then the buttons show a "coming soon" toast instead of opening a dead link.
export const TG = {
  bot: { username: "CakeOutUzBot", live: false },     // sign-in, orders, payments (Click / Payme / Uzum)
  channel: { username: "cakeout_uz", live: false },   // news and promotions
  group: { username: "cakeout_chat", live: false },   // reviews, questions, discussion
  miniAppName: "app",                                  // set in @BotFather → /newapp → short name
};

export type TgTarget = "bot" | "channel" | "group" | "miniapp";

/** A t.me link. `start` must be ≤ 64 chars of [A-Za-z0-9_-] (Telegram deep-link rule). */
export function tgUrl(target: TgTarget, start?: string): string {
  const q = start ? `?start${target === "miniapp" ? "app" : ""}=${start.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64)}` : "";
  if (target === "miniapp") return `https://t.me/${TG.bot.username}/${TG.miniAppName}${q}`;
  return `https://t.me/${TG[target].username}${q}`;
}

export const tgLive = (target: TgTarget) => (target === "miniapp" ? TG.bot.live : TG[target].live);

export type TgUser = { id: number; first_name: string; last_name?: string; username?: string; photo_url?: string };

type WebApp = {
  initData: string;
  initDataUnsafe: { user?: TgUser };
  ready: () => void;
  expand: () => void;
  openTelegramLink: (url: string) => void;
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
export function miniAppUser(): Promise<TgUser | null> {
  if (!inMiniApp()) return Promise.resolve(null);
  return new Promise((resolve) => {
    const done = () => {
      const wa = window.Telegram?.WebApp;
      wa?.ready();
      wa?.expand();
      resolve(wa?.initDataUnsafe?.user ?? null);
    };
    if (window.Telegram?.WebApp) return done();
    const s = document.createElement("script");
    s.src = "https://telegram.org/js/telegram-web-app.js";
    s.onload = done;
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
  });
}

/** Open a Telegram link: inside the Mini App use Telegram's own navigation, otherwise a new tab. */
export function openTelegram(url: string) {
  const wa = window.Telegram?.WebApp;
  if (inMiniApp() && wa) wa.openTelegramLink(url);
  else window.open(url, "_blank", "noopener");
}
