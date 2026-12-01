// Security: hashed single-use + expiring pickup codes, door-reader keys, PIN-guessing lockout,
// order idempotency, rate limits on logins and orders.  Run before e2e-pilot.mjs.
import { execFileSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";

const API = process.env.API ?? "http://127.0.0.1:8787";
const BOT_TOKEN = "111111:LOCAL-TEST-TOKEN-not-real";
let failed = 0;
const ok = (cond, msg, extra = "") => { console.log(`${cond ? "✓" : "✗"} ${msg}${cond ? "" : "  " + extra}`); if (!cond) failed++; };
async function call(method, path, body, token, headers = {}) {
  const res = await fetch(API + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch {}
  return { status: res.status, data };
}
function widget(id, first_name, tamper = false) {
  const f = { id, first_name, auth_date: Math.floor(Date.now() / 1000) };
  const check = Object.keys(f).sort().map((k) => `${k}=${f[k]}`).join("\n");
  const hash = createHmac("sha256", createHash("sha256").update(BOT_TOKEN).digest()).update(check).digest("hex");
  return { ...f, hash: tamper ? "0".repeat(64) : hash };
}
const login = async (id, n) => (await call("POST", "/auth/telegram", widget(id, n))).data.token;
const sql = (q) => execFileSync("npx", ["wrangler", "d1", "execute", "cakeout", "--local", "--json", "--command", q], { stdio: "pipe" }).toString();
const admin = (await call("POST", "/auth/dev", { id: 1001, first_name: "Admin" })).data.token;
const cust = await login(7801, "Dildora");
const P = "smk-univ"; // a fridge no other suite scans (this suite locks its reader on purpose)
const pay = async (items, headers = {}) => {
  const o = (await call("POST", "/orders", { pointId: P, payMethod: "click", items }, cust, headers)).data;
  const p = (await call("POST", `/orders/${o.id}/demo-pay`, null, cust)).data;
  return { ...o, ...p };
};

// 1. Pickup codes are stored only as hashes
const o1 = await pay([{ productId: "red-velvet", variant: "whole", qty: 1 }]);
ok(/^CO2\.[A-Z0-9]{8}\.[0-9a-f]{32}$/.test(o1.qr) && /^\d{6}$/.test(o1.pin), "paid order gets a 128-bit QR token and a 6-digit PIN");
const row = JSON.parse(sql(`SELECT * FROM pickup_credentials WHERE order_id = '${o1.id}'`))[0].results[0];
ok(row && row.qr_hash.length === 64 && !row.qr_hash.includes(o1.qr.split(".")[2]) && row.pin_hash !== o1.pin, "database holds only keyed hashes, not the codes");
const plain = JSON.parse(sql(`SELECT pickup_code FROM orders WHERE id = '${o1.id}'`))[0].results[0].pickup_code;
ok(plain === "", "no plain-text pickup code on the order");
const mine = (await call("GET", "/orders", null, cust)).data.find((o) => o.id === o1.id);
ok(mine.qr === o1.qr && mine.pickup_code === o1.pin && mine.pickup_state === "active" && !!mine.pickup_expires_at, "My orders shows the same codes with an expiry");

// 2. Door readers: own key, own fridge only
ok((await call("POST", "/admin/lockers/devices", { pointId: P, name: "x" }, cust)).status === 403, "only admins add door readers");
const dev = (await call("POST", "/admin/lockers/devices", { pointId: P, name: "Univ reader 1" }, admin)).data;
ok(/^dev_[0-9a-f]{12}$/.test(dev.id) && dev.key.length === 48, "admin adds a reader; key shown once");
const listed = (await call("GET", "/admin/lockers/devices", null, admin)).data.find((d) => d.id === dev.id);
ok(listed && !("key" in listed) && !("key_hash" in listed), "device list never shows keys");
const asDev = (body, id = dev.id, key = dev.key) => call("POST", "/locker/scan", body, null, { "x-device-id": id, "x-locker-key": key });
ok((await asDev({ pointId: P, code: o1.qr }, dev.id, "wrong-key")).status === 401, "wrong device key is refused");
ok((await asDev({ pointId: "tsh-chilonzor", code: o1.qr })).status === 403, "a reader can't open another fridge");
const open = await asDev({ pointId: P, code: o1.qr });
ok(open.data?.open === true, "reader with its key opens the door for a valid QR", JSON.stringify(open.data));
ok((await asDev({ pointId: P, code: o1.qr })).data.reason === "already_collected", "the same QR is single-use (replay refused)");
ok((await asDev({ pointId: P, code: o1.pin })).data.reason === "already_collected", "its PIN is used up too");
ok((await call("GET", "/orders", null, cust)).data.find((o) => o.id === o1.id).qr === null, "collected order no longer shows codes");

// 3. Expiry and re-issue
const o2 = await pay([{ productId: "red-velvet", variant: "portion", qty: 1 }]);
sql(`UPDATE pickup_credentials SET expires_at = datetime('now', '-1 minute') WHERE order_id = '${o2.id}'`);
ok((await asDev({ pointId: P, code: o2.qr })).data.reason === "expired", "expired QR keeps the door shut");
const m2 = (await call("GET", "/orders", null, cust)).data.find((o) => o.id === o2.id);
ok(m2.pickup_state === "expired" && m2.qr === null, "customer sees the code expired");
ok((await call("POST", `/admin/orders/${o2.id}/pickup/reissue`, null, admin)).status === 200, "admin re-issues the pickup code");
const m2b = (await call("GET", "/orders", null, cust)).data.find((o) => o.id === o2.id);
ok(m2b.pickup_state === "active" && m2b.qr && m2b.qr !== o2.qr, "new codes are different");
ok((await asDev({ pointId: P, code: o2.qr })).data.reason === "invalid_qr", "the old QR no longer works");
ok((await asDev({ pointId: P, code: m2b.qr })).data.open === true, "the new QR opens the door");

// 4. Deactivated reader
await call("DELETE", `/admin/lockers/devices/${dev.id}`, null, admin);
ok((await asDev({ pointId: P, code: "123456" })).status === 401, "a switched-off reader can't open anything");

// 5. PIN guessing lockout (admin simulator counts too)
const o3 = await pay([{ productId: "red-velvet", variant: "portion", qty: 1 }]);
// Replays and expired codes earlier in this suite already count as wrong attempts at this fridge.
const answers = [];
for (let i = 0; i < 10; i++) {
  const guess = String((Number(o3.pin) + 1 + i) % 1_000_000).padStart(6, "0");
  answers.push((await call("POST", "/locker/scan", { pointId: P, code: guess }, admin)).data.reason);
}
ok(answers[0] === "invalid_qr" && answers.at(-1) === "too_many_attempts", "wrong PINs are refused, then the reader locks", answers.join(","));
ok((await call("POST", "/locker/scan", { pointId: P, code: o3.pin }, admin)).data.reason === "too_many_attempts", "after 10 wrong codes the reader is locked — even the right PIN waits");

// 6. Idempotent order creation
const key = `chk-${Date.now()}`;
const body = { pointId: "tsh-chilonzor", payMethod: "payme", items: [{ productId: "tiramisu", variant: "whole", qty: 1 }] };
const [a, b] = await Promise.all([call("POST", "/orders", body, cust, { "idempotency-key": key }), call("POST", "/orders", body, cust, { "idempotency-key": key })]);
const ids = [a, b].map((r) => r.data?.id).filter(Boolean);
ok((a.status === 201 && (b.status === 409 || b.data?.id === a.data.id)) || (b.status === 201 && (a.status === 409 || a.data?.id === b.data.id)), "two simultaneous submits with one key make one order", JSON.stringify([a.status, b.status]));
const again = await call("POST", "/orders", body, cust, { "idempotency-key": key });
ok(again.status === 200 && again.data.replayed === true && again.data.id === ids[0], "a retry with the same key returns the first order");
ok((await call("POST", "/orders", body, cust, { "idempotency-key": "no" })).data?.error === "bad_idempotency_key", "malformed keys are refused");

// 7. Rate limits
const ip = { "cf-connecting-ip": "203.0.113.77" };
for (let i = 0; i < 20; i++) await call("POST", "/auth/telegram", widget(7802, "X", true), null, ip);
ok((await call("POST", "/auth/telegram", widget(7802, "X"), null, ip)).status === 429, "after 20 failed logins from one address, logins wait 10 minutes");
ok((await call("POST", "/auth/telegram", widget(7803, "Y"))).status === 200, "other addresses are unaffected");
const spam = await login(7804, "Z");
let last;
for (let i = 0; i < 21; i++) last = await call("POST", "/orders", { pointId: "tsh-chilonzor", payMethod: "click", items: [] }, spam);
ok(last.status === 429, "more than 20 order attempts a minute are refused");

console.log(failed ? `\n${failed} FAILED` : "\nAll security checks passed");
process.exit(failed ? 1 : 0);
