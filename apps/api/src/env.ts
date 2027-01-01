export type Env = {
  DB: D1Database;
  SITE_ORIGIN: string;
  BOT_USERNAME: string;
  BOT_TOKEN: string;
  WEBHOOK_SECRET: string;
  SESSION_SECRET: string;
  ADMIN_TG_IDS?: string;
  PAYMENT_TOKEN_CLICK?: string;
  PAYMENT_TOKEN_PAYME?: string;
  PAYMENT_TOKEN_UZUM?: string;
  /** "1" = demo payments: the pay page approves instantly (until real Click/Payme are installed). */
  DEMO_PAYMENTS?: string;
  /** Shared key the refrigerators' QR readers send with each scan. */
  /** "1" in local dev: log Telegram API calls instead of sending them. */
  TG_DRY_RUN?: string;
  /** "1" on staging only: the test site. Unlike TG_DRY_RUN it lets the test bot send real messages. */
  TEST_SITE?: string;
  /** Staging only: the number of the bot that `npm run test-bot` connected. Every bot token starts with its bot's number. */
  TEST_BOT_ID?: string;
  /** "1" on staging / local only (see isTestSite): the app offers a made-up test customer. */
  TEST_GUESTS?: string;
  /** "1" on staging only: fridges refill and paid orders move on by themselves (testplay.ts). */
  TEST_PLAY?: string;
  DEV_LOGIN_KEY?: string;
  PICKUP_SECRET?: string; // optional: separate secret for pickup codes and device keys (defaults to SESSION_SECRET) // staging only: required header for POST /auth/dev
};

/** Local development or the test site, never production: made-up users, test sign-in, the sample bakery. */
export const isTestSite = (env: Env) => env.TG_DRY_RUN === "1" || env.TEST_SITE === "1";
/** May this server use the bot whose token it has? The test site only uses the one that `npm run test-bot` connected, so a token
 *  stored there for anything else (the live bot's, for example) can never reach real people or move that bot to the test site. */
export const hasBot = (env: Env) => env.TG_DRY_RUN !== "1" && !!env.BOT_TOKEN && (!isTestSite(env) || (!!env.TEST_BOT_ID && env.BOT_TOKEN.startsWith(`${env.TEST_BOT_ID}:`)));
/** The token that Telegram sign-ins are checked with. Empty: nobody can sign in through Telegram. */
export const signInToken = (env: Env) => (env.TG_DRY_RUN === "1" || hasBot(env) ? env.BOT_TOKEN : "");
/** Test site: sample bakers, customers and fridge staff act by themselves (testplay.ts, testbakery.ts). */
export const testPlay = (env: Env) => env.TEST_PLAY === "1" && isTestSite(env) && env.DEMO_PAYMENTS === "1";

export type Role = "customer" | "provider" | "admin";
export type UserRow = { tg_id: number; first_name: string; last_name: string | null; username: string | null; photo_url: string | null; phone: string | null; lang: string; role: Role };

export const isAdminId = (env: Env, id: number) =>
  (env.ADMIN_TG_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean).includes(String(id));

/** Short, unambiguous order id (no 0/O/1/I), safe for Telegram deep links. */
export function newOrderId() {
  const abc = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const b = crypto.getRandomValues(new Uint8Array(8));
  return [...b].map((x) => abc[x % abc.length]).join("");
}

export const json = <T = unknown>(s: string | null | undefined, fallback: T): T => {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
};
