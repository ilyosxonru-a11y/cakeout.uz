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
  /** "1" on staging / local only (see isTestSite): the app offers a made-up test customer. */
  TEST_GUESTS?: string;
  /** "1" on staging only: fridges refill and paid orders move on by themselves (testplay.ts). */
  TEST_PLAY?: string;
  DEV_LOGIN_KEY?: string;
  PICKUP_SECRET?: string; // optional: separate secret for pickup codes and device keys (defaults to SESSION_SECRET) // staging only: required header for POST /auth/dev
};

/** Local development or the test site, never production: made-up users, test sign-in, the sample bakery. */
export const isTestSite = (env: Env) => env.TG_DRY_RUN === "1" || env.TEST_SITE === "1";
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
