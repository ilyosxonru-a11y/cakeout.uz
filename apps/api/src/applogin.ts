// "Sign in with Telegram" from the Android app, where Telegram's own web sign-in isn't available.
//   1. The app starts a sign-in: it gets a bot link, a secret only it knows, and a two-digit number to show.
//   2. The person opens the bot and taps the number they see in the app (so a link sent by someone else doesn't work blindly).
//   3. The app, holding the secret, collects its session once.
import type { Env } from "./env";

export const LOGIN_MINUTES = 5;
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const random = (bytes: number) => hex(crypto.getRandomValues(new Uint8Array(bytes)));
const sha = async (s: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const randomNumber = () => 10 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90);

export async function startLogin(env: Env) {
  const code = random(12), poll = random(24), number = randomNumber();
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM app_logins WHERE expires_at <= datetime('now')`),
    env.DB.prepare(`INSERT INTO app_logins (code_hash, poll_hash, number, expires_at) VALUES (?, ?, ?, datetime('now', '+${LOGIN_MINUTES} minutes'))`).bind(await sha(code), await sha(poll), number),
  ]);
  return { poll, number, url: `https://t.me/${env.BOT_USERNAME}?start=login_${code}`, minutes: LOGIN_MINUTES };
}

/** Three numbers for the bot's buttons: the right one and two others, in random order. Null = expired or already used. */
export async function loginChoices(env: Env, code: string): Promise<number[] | null> {
  const r = await env.DB.prepare(`SELECT number FROM app_logins WHERE code_hash = ? AND status = 'pending' AND expires_at > datetime('now')`).bind(await sha(code)).first<{ number: number }>();
  if (!r) return null;
  const set = new Set([r.number]);
  while (set.size < 3) set.add(randomNumber());
  return [...set].sort((a, b) => ((a * 7919 + r.number) % 97) - ((b * 7919 + r.number) % 97));
}

/** One try only: a wrong number refuses the sign-in. */
export async function confirmLogin(env: Env, code: string, number: number, tgId: number): Promise<boolean> {
  const r = await env.DB.prepare(
    `UPDATE app_logins SET status = CASE WHEN number = ? THEN 'confirmed' ELSE 'refused' END, tg_id = ?
     WHERE code_hash = ? AND status = 'pending' AND expires_at > datetime('now') RETURNING status`,
  ).bind(number, tgId, await sha(code)).first<{ status: string }>();
  return r?.status === "confirmed";
}

export async function pollLogin(env: Env, poll: string): Promise<{ state: "pending" | "refused" | "expired" } | { tgId: number }> {
  const h = await sha(poll);
  // Collected and removed in one step, so a session is handed out once.
  const done = await env.DB.prepare(`DELETE FROM app_logins WHERE poll_hash = ? AND status = 'confirmed' AND expires_at > datetime('now') RETURNING tg_id`).bind(h).first<{ tg_id: number }>();
  if (done) return { tgId: done.tg_id };
  const r = await env.DB.prepare(`SELECT status FROM app_logins WHERE poll_hash = ? AND expires_at > datetime('now')`).bind(h).first<{ status: string }>();
  return { state: !r ? "expired" : r.status === "refused" ? "refused" : "pending" };
}
