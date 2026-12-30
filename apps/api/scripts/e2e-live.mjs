// The pilot's real configuration: demo payments OFF, only Click connected (through Telegram Payments).
// Walks one order from cart to collected, and checks that every demo shortcut is closed.
// Needs an API started with DEMO_PAYMENTS=0 (run-e2e.mjs does that for this suite only).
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
function widget(id, first_name) {
  const f = { id, first_name, auth_date: Math.floor(Date.now() / 1000) };
  const check = Object.keys(f).sort().map((k) => `${k}=${f[k]}`).join("\n");
  return { ...f, hash: createHmac("sha256", createHash("sha256").update(BOT_TOKEN).digest()).update(check).digest("hex") };
}
const login = async (id, n) => (await call("POST", "/auth/telegram", widget(id, n))).data.token;
const hook = (u) => fetch(`${API}/tg/webhook`, { method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "local-webhook-secret" }, body: JSON.stringify(u) });
const admin = (await call("POST", "/auth/dev", { id: 1001, first_name: "Admin" })).data.token;
const cust = await login(8801, "Haqiqiy mijoz");
const P = "tsh-chilonzor";
const mine = async (id) => (await call("GET", "/orders", null, cust)).data.find((o) => o.id === id);
const dev = (await call("POST", "/admin/lockers/devices", { pointId: P, name: "Pilot reader" }, admin)).data;
const D = { "x-device-id": dev.id, "x-locker-key": dev.key };

// 1. Only what can really be paid is offered
ok((await call("GET", "/health/deep")).data.demoPayments === false, "demo payments are off");
const methods = (await call("GET", "/payments/methods")).data;
ok(methods.find((m) => m.method === "click").provider === "telegram" && methods.filter((m) => m.available).length === 1, "only Click is offered (the one with a token)");
ok((await call("POST", "/orders", { pointId: P, payMethod: "payme", items: [{ productId: "halva", variant: "kg", qty: 2 }] }, cust)).data?.error === "payment_method_unavailable", "an unconnected method can't create an order");

// 2. The order: paid only by a real Telegram payment
const o = (await call("POST", "/orders", { pointId: P, payMethod: "click", items: [{ productId: "halva", variant: "kg", qty: 2 }] }, cust)).data;
ok(o.demo === false && o.payUrl.includes(`start=pay_${o.id}`), "checkout sends the customer to the bot", JSON.stringify(o));
ok((await mine(o.id)).pay.demo === false && (await mine(o.id)).pay.payUrl === o.payUrl, "'Pay' in My orders goes to the bot too, never to the demo page");
ok((await call("POST", `/orders/${o.id}/demo-pay`, null, cust)).status === 403 && (await mine(o.id)).status === "awaiting_payment", "nobody can mark an order paid for free");
await hook({ message: { chat: { id: 8801, type: "private" }, from: { id: 8801, first_name: "H" }, successful_payment: { invoice_payload: o.id, total_amount: o.total * 100, currency: "UZS", telegram_payment_charge_id: "live_1" } } });
const paid = await mine(o.id);
ok(paid.status === "paid" && paid.demo_paid === 0, "the Telegram payment marks it paid");
ok(paid.qr === null && paid.pickup_code === null, "no pickup code yet: the order isn't in the fridge");

// 3. Fridge: code appears after loading, opens once, collected when the door closes
const load = (await call("POST", "/operator/load", { orderId: o.id }, admin)).data;
await call("POST", "/locker/events", { pointId: P, type: "door_closed", compartmentId: load.compartmentId }, null, D);
const ready = await mine(o.id);
ok(ready.status === "ready" && !!ready.qr && ready.cell === load.label, "loaded → ready, with code and compartment");
const scan = (await call("POST", "/locker/scan", { pointId: P, code: ready.qr }, null, D)).data;
ok(scan.open === true && scan.cell === load.label, "the fridge's own reader opens the right compartment", JSON.stringify(scan));
await call("POST", "/locker/events", { pointId: P, type: "door_closed", compartmentId: load.compartmentId }, null, D);
ok((await mine(o.id)).status === "picked_up", "door closed → collected");

// 4. Refund of real money is recorded as "return it in the provider's cabinet"
await call("POST", `/admin/orders/${o.id}/refund`, { all: true, reason: "Sifat bo'yicha" }, admin);
ok((await call("GET", `/admin/orders/${o.id}`, null, admin)).data.refunds[0].method === "manual", "refund is marked manual: the admin must send the money back");

console.log(failed ? `\n${failed} FAILED` : "\nAll live-mode checks passed");
process.exit(failed ? 1 : 0);
