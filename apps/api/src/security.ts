// Security building blocks: rate limits, pickup credentials (hashed, single-use, time-limited),
// door-reader keys and order idempotency keys.
import type { Env } from "./env";
import { safeEqual } from "./auth";
import { codeExpiry } from "./pickup";

const enc = new TextEncoder();
async function hmacHex(secret: string, data: string) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(data)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const pepper = (env: Env) => env.PICKUP_SECRET || env.SESSION_SECRET;
const sqlNow = (plusHours = 0) => new Date(Date.now() + plusHours * 3600_000).toISOString().slice(0, 19).replace("T", " ");

// ── Rate limits ──
/** Count one event for `key`; false once more than `limit` happened in the current `windowSec` window. */
export async function hit(env: Env, key: string, limit: number, windowSec: number) {
  const w = Math.floor(Date.now() / 1000 / windowSec) * windowSec;
  const r = await env.DB.prepare(
    `INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
     ON CONFLICT(key) DO UPDATE SET count = CASE WHEN window_start = excluded.window_start THEN count + 1 ELSE 1 END, window_start = excluded.window_start
     RETURNING count`,
  ).bind(key, w).first<{ count: number }>();
  return (r?.count ?? 1) <= limit;
}
/** Read-only: is `key` already over `limit` in this window? */
export async function blocked(env: Env, key: string, limit: number, windowSec: number) {
  const w = Math.floor(Date.now() / 1000 / windowSec) * windowSec;
  const r = await env.DB.prepare(`SELECT count FROM rate_limits WHERE key = ? AND window_start = ?`).bind(key, w).first<{ count: number }>();
  return (r?.count ?? 0) >= limit;
}
export const pruneRateLimits = (env: Env) => env.DB.prepare(`DELETE FROM rate_limits WHERE window_start < ?`).bind(Math.floor(Date.now() / 1000) - 86400).run();

// ── Pickup credentials ──
// The QR token and PIN are derived from a server secret + order id + version, so the server can show them again to
// the customer without storing them; the database keeps only keyed hashes, an expiry and a used-at time.
export const PICKUP_TTL_HOURS = 72;
export const SCAN_FAIL_LIMIT = 10; // wrong codes per fridge per window before the reader is locked out
export const SCAN_FAIL_WINDOW = 300;
export const SCAN_FAIL_DAY_LIMIT = 40; // wrong codes per fridge per day before the reader stops until tomorrow

async function derive(env: Env, orderId: string, version: number) {
  const qr = (await hmacHex(pepper(env), `pickup-qr:${orderId}:${version}`)).slice(0, 32); // 128-bit token
  const n = Number.parseInt((await hmacHex(pepper(env), `pickup-pin:${orderId}:${version}`)).slice(0, 12), 16);
  return { token: qr, pin: String(n % 1_000_000).padStart(6, "0") };
}
const hashOf = (env: Env, kind: "qr" | "pin", v: string) => hmacHex(pepper(env), `pickup-hash:${kind}:${v}`);
export const qrPayload = (orderId: string, token: string) => `CO2.${orderId}.${token}`;

type Cred = { order_id: string; point_id: string; version: number; qr_hash: string; pin_hash: string; expires_at: string; used_at: string | null };

/** Create (or replace, with a new version) the pickup credential for an order. PINs are unique among a fridge's active codes. */
export async function issueCredential(env: Env, orderId: string, pointId: string) {
  const cur = await env.DB.prepare(`SELECT version FROM pickup_credentials WHERE order_id = ?`).bind(orderId).first<{ version: number }>();
  const o = await env.DB.prepare(`SELECT pickup_date FROM orders WHERE id = ?`).bind(orderId).first<{ pickup_date: string | null }>();
  const expiresAt = codeExpiry(o?.pickup_date, PICKUP_TTL_HOURS);
  let version = (cur?.version ?? 0) + 1;
  for (let i = 0; i < 25; i++, version++) {
    const { token, pin } = await derive(env, orderId, version);
    const pinHash = await hashOf(env, "pin", pin);
    const clash = await env.DB.prepare(
      `SELECT 1 FROM pickup_credentials WHERE point_id = ? AND pin_hash = ? AND order_id != ? AND used_at IS NULL AND expires_at > datetime('now')`,
    ).bind(pointId, pinHash, orderId).first();
    if (clash) continue;
    await env.DB.prepare(
      `INSERT INTO pickup_credentials (order_id, point_id, version, qr_hash, pin_hash, expires_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(order_id) DO UPDATE SET point_id = excluded.point_id, version = excluded.version, qr_hash = excluded.qr_hash, pin_hash = excluded.pin_hash,
         issued_at = datetime('now'), expires_at = excluded.expires_at, used_at = NULL, failed_attempts = 0`,
    ).bind(orderId, pointId, version, await hashOf(env, "qr", token), pinHash, expiresAt).run();
    return { qr: qrPayload(orderId, token), pin, expiresAt };
  }
  throw new Error("could not issue a unique PIN");
}

/** What the customer sees: the codes if the credential is still valid, or why not. Issues one if the order has none yet. */
export async function credentialFor(env: Env, orderId: string, pointId: string): Promise<{ qr: string | null; pin: string | null; expiresAt: string | null; state: "active" | "used" | "expired" }> {
  const c = await env.DB.prepare(`SELECT * FROM pickup_credentials WHERE order_id = ?`).bind(orderId).first<Cred>();
  if (!c) { const n = await issueCredential(env, orderId, pointId); return { ...n, state: "active" }; }
  if (c.used_at) return { qr: null, pin: null, expiresAt: c.expires_at, state: "used" };
  if (c.expires_at <= sqlNow()) return { qr: null, pin: null, expiresAt: c.expires_at, state: "expired" };
  const { token, pin } = await derive(env, orderId, c.version);
  return { qr: qrPayload(orderId, token), pin, expiresAt: c.expires_at, state: "active" };
}

/** The order reached the fridge: its code stays the same, and the customer gets the full time to collect from now. */
export async function renewCode(env: Env, orderId: string, pointId: string) {
  const c = await credentialFor(env, orderId, pointId);
  if (c.state === "expired") return issueCredential(env, orderId, pointId); // its PIN may already belong to someone else
  if (c.state === "active") await env.DB.prepare(`UPDATE pickup_credentials SET expires_at = MAX(expires_at, ?) WHERE order_id = ?`).bind(sqlNow(PICKUP_TTL_HOURS), orderId).run();
  return c;
}

/** Check a scanned QR or typed PIN at a fridge. Never trusts the order id alone. */
export async function checkCredential(env: Env, pointId: string, code: string): Promise<{ orderId: string } | { reason: string; pointId?: string }> {
  const raw = (code ?? "").trim();
  const m = raw.match(/^CO2\.([A-Z0-9]{8})\.([0-9a-f]{32})$/);
  let c: Cred | null = null;
  if (m) {
    c = await env.DB.prepare(`SELECT * FROM pickup_credentials WHERE order_id = ?`).bind(m[1]).first<Cred>();
    if (!c || !safeEqual(c.qr_hash, await hashOf(env, "qr", m[2]))) return { reason: "invalid_qr" };
  } else if (/^\d{6}$/.test(raw.replace(/\s/g, ""))) {
    c = await env.DB.prepare(`SELECT * FROM pickup_credentials WHERE point_id = ? AND pin_hash = ? ORDER BY issued_at DESC LIMIT 1`)
      .bind(pointId, await hashOf(env, "pin", raw.replace(/\s/g, ""))).first<Cred>();
    if (!c) return { reason: "invalid_qr" };
  } else return { reason: "invalid_qr" };
  if (c.point_id !== pointId) return { reason: "wrong_refrigerator", pointId: c.point_id };
  if (c.used_at) return { reason: "already_collected" };
  if (c.expires_at <= sqlNow()) return { reason: "expired" };
  return { orderId: c.order_id };
}

/** Undo a use when the door couldn't be opened for it (e.g. the order isn't in a compartment yet). */
export const releaseCredential = (env: Env, orderId: string) =>
  env.DB.prepare(`UPDATE pickup_credentials SET used_at = NULL WHERE order_id = ?`).bind(orderId).run();

/** Single use: only the first caller wins. */
export async function useCredential(env: Env, orderId: string) {
  const r = await env.DB.prepare(`UPDATE pickup_credentials SET used_at = datetime('now') WHERE order_id = ? AND used_at IS NULL`).bind(orderId).run();
  return r.meta.changes === 1;
}

// ── Door readers (one key per device, bound to one fridge) ──
const deviceHash = (env: Env, key: string) => hmacHex(pepper(env), `device-key:${key}`);
export async function createDevice(env: Env, pointId: string, name: string) {
  const rnd = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const id = `dev_${rnd(6)}`, key = rnd(24);
  await env.DB.prepare(`INSERT INTO locker_devices (id, point_id, name, key_hash) VALUES (?, ?, ?, ?)`).bind(id, pointId, name.trim().slice(0, 60), await deviceHash(env, key)).run();
  return { id, key }; // the key is shown once; only its hash is stored
}
/** The device's fridge if id + key are right and the device is active. */
export async function deviceFridge(env: Env, id: string | undefined, key: string | undefined) {
  if (!id || !key) return null;
  const d = await env.DB.prepare(`SELECT point_id, key_hash FROM locker_devices WHERE id = ? AND active = 1`).bind(id).first<{ point_id: string; key_hash: string }>();
  if (!d || !safeEqual(d.key_hash, await deviceHash(env, key))) return null;
  await env.DB.prepare(`UPDATE locker_devices SET last_seen_at = datetime('now') WHERE id = ?`).bind(id).run();
  return d.point_id;
}

// ── Idempotency (order creation) ──
export const validIdemKey = (k: string | undefined) => !!k && /^[A-Za-z0-9_-]{8,64}$/.test(k);
/** Claim a key. Returns "new" (go ahead), the existing order id, or "in_progress". */
export async function claimIdemKey(env: Env, userId: number, key: string): Promise<"new" | "in_progress" | { orderId: string }> {
  const r = await env.DB.prepare(`INSERT OR IGNORE INTO idempotency_keys (user_tg_id, key) VALUES (?, ?)`).bind(userId, key).run();
  if (r.meta.changes === 1) return "new";
  const row = await env.DB.prepare(`SELECT order_id FROM idempotency_keys WHERE user_tg_id = ? AND key = ?`).bind(userId, key).first<{ order_id: string | null }>();
  return row?.order_id ? { orderId: row.order_id } : "in_progress";
}
export const finishIdemKey = (env: Env, userId: number, key: string, orderId: string | null) =>
  orderId
    ? env.DB.prepare(`UPDATE idempotency_keys SET order_id = ? WHERE user_tg_id = ? AND key = ?`).bind(orderId, userId, key).run()
    : env.DB.prepare(`DELETE FROM idempotency_keys WHERE user_tg_id = ? AND key = ? AND order_id IS NULL`).bind(userId, key).run();
