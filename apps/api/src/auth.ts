// Telegram authentication + signed sessions, using Web Crypto (works in Workers and Node).
// Docs: https://core.telegram.org/widgets/login#checking-authorization
//       https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app

const enc = new TextEncoder();

async function hmac(key: ArrayBuffer | Uint8Array, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, enc.encode(data));
}
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Constant-time compare, so a wrong hash can't be guessed character by character. */
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export type TgUser = { id: number; first_name: string; last_name?: string; username?: string; photo_url?: string; language_code?: string };

const MAX_AGE_S = 24 * 60 * 60; // reject logins older than a day (replay protection)

/** Verify data from the Telegram Login Widget (its fields + hash). */
export async function verifyLoginWidget(data: Record<string, string | number>, botToken: string, now = Date.now()): Promise<TgUser | null> {
  const { hash, ...fields } = data;
  if (!botToken) return null; // no bot connected: an empty key would accept forged data
  if (typeof hash !== "string" || !fields.id || !fields.auth_date) return null;
  if (now / 1000 - Number(fields.auth_date) > MAX_AGE_S) return null;
  const check = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join("\n");
  const secret = await crypto.subtle.digest("SHA-256", enc.encode(botToken));
  if (!safeEqual(hex(await hmac(secret, check)), hash)) return null;
  return {
    id: Number(fields.id),
    first_name: String(fields.first_name ?? ""),
    last_name: fields.last_name ? String(fields.last_name) : undefined,
    username: fields.username ? String(fields.username) : undefined,
    photo_url: fields.photo_url ? String(fields.photo_url) : undefined,
  };
}

/** Verify Mini App initData (the raw query string from Telegram.WebApp.initData). */
export async function verifyInitData(initData: string, botToken: string, now = Date.now()): Promise<TgUser | null> {
  if (!botToken) return null; // no bot connected: an empty key would accept forged data
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  const authDate = Number(params.get("auth_date"));
  if (!authDate || now / 1000 - authDate > MAX_AGE_S) return null;
  const check = [...params.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = await hmac(enc.encode("WebAppData"), botToken);
  if (!safeEqual(hex(await hmac(secret, check)), hash)) return null;
  try {
    const u = JSON.parse(params.get("user") ?? "null") as TgUser | null;
    return u && u.id ? u : null;
  } catch {
    return null;
  }
}

// ── Sessions: "<base64url(payload)>.<base64url(hmac)>", sent as a Bearer token ──
const b64u = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

const SESSION_DAYS = 30;

export async function signSession(tgId: number, secret: string, now = Date.now()): Promise<string> {
  const payload = b64u(enc.encode(JSON.stringify({ sub: tgId, exp: Math.floor(now / 1000) + SESSION_DAYS * 86400 })));
  return `${payload}.${b64u(await hmac(enc.encode(secret), payload))}`;
}

export async function readSession(token: string | undefined, secret: string, now = Date.now()): Promise<number | null> {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  if (!safeEqual(b64u(await hmac(enc.encode(secret), payload)), sig)) return null;
  try {
    const { sub, exp } = JSON.parse(new TextDecoder().decode(fromB64u(payload)));
    return typeof sub === "number" && exp > now / 1000 ? sub : null;
  } catch {
    return null;
  }
}
