// Payments: available methods, the 30-minute hold (countdown, late payment refused, stock returned),
// declined payments with retry, late Telegram payments declined, and the finance report.
import { execFileSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { submitProduct } from "./helpers.mjs";

const API = process.env.API ?? "http://127.0.0.1:8787";
const BOT_TOKEN = "111111:LOCAL-TEST-TOKEN-not-real";
let failed = 0;
const ok = (cond, msg, extra = "") => { console.log(`${cond ? "✓" : "✗"} ${msg}${cond ? "" : "  " + extra}`); if (!cond) failed++; };
async function call(method, path, body, token) {
  const res = await fetch(API + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch {}
  return { status: res.status, data };
}
function widget(id, first_name) {
  const f = { id, first_name, auth_date: Math.floor(Date.now() / 1000) };
  const check = Object.keys(f).sort().map((k) => `${k}=${f[k]}`).join("\n");
  return { ...f, hash: createHmac("sha256", createHash("sha256").update(BOT_TOKEN).digest()).update(check).digest("hex") };
}
const login = async (id, n) => (await call("POST", "/auth/telegram", widget(id, n))).data.token;
const sql = (q) => execFileSync("npx", ["wrangler", "d1", "execute", "cakeout", "--local", "--command", q], { stdio: "pipe" });
const hook = (u) => fetch(API + "/tg/webhook", { method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "local-webhook-secret" }, body: JSON.stringify(u) });
const admin = (await call("POST", "/auth/dev", { id: 1001, first_name: "Admin" })).data.token;
const cust = await login(8201, "Muhabbat");
const P = "tsh-sergeli";
const stock = async (pid, v) => (await call("GET", `/stock?point=${P}`)).data.find((r) => r.product_id === pid && r.variant === v)?.qty ?? 0;
const order = (items, payMethod = "click") => call("POST", "/orders", { pointId: P, payMethod, items }, cust);

// 1. Methods
const methods = (await call("GET", "/payments/methods")).data;
ok(methods.length === 3 && methods.every((m) => m.available && m.provider === "simulated"), "demo mode: Click, Payme and Uzum go through the simulated provider");

// 2. Hold countdown
const o1 = await order([{ productId: "halva", variant: "kg", qty: 1 }]);
const left = (new Date(o1.data.holdExpiresAt.replace(" ", "T") + "Z") - Date.now()) / 60000;
ok(o1.status === 201 && o1.data.provider === "simulated" && left > 29 && left <= 30, "new order returns its provider and a 30-minute hold");
ok(!!(await call("GET", "/orders", null, cust)).data.find((o) => o.id === o1.data.id).hold_expires_at, "My orders shows when the hold ends");

ok((await call("GET", "/orders", null, cust)).data.find((o) => o.id === o1.data.id).pay?.payUrl === o1.data.payUrl, "My orders gets the pay link from the server (one switch for demo or real)");

// 3. Declined, then retried
ok((await call("POST", `/orders/${o1.data.id}/demo-fail`, null, cust)).data?.status === "awaiting_payment", "a declined payment leaves the order unpaid");
ok((await call("POST", `/orders/${o1.data.id}/demo-pay`, null, cust)).status === 200, "retrying within the hold succeeds");
const ev = (await call("GET", `/admin/payments?order=${o1.data.id}`, null, admin)).data.events.map((e) => e.type);
ok(ev.includes("failed") && ev.includes("succeeded"), "both the decline and the success are in the payment log", ev.join(","));

// 4. Paying after the hold
const before = await stock("halva", "kg");
const o2 = await order([{ productId: "halva", variant: "kg", qty: 3 }]);
ok(o2.status === 201 && await stock("halva", "kg") === before - 300, "the order holds 300 g of halva", JSON.stringify(o2.data));
sql(`UPDATE orders SET created_at = datetime('now', '-31 minutes') WHERE id = '${o2.data.id}'`);
ok((await call("POST", `/orders/${o2.data.id}/demo-pay`, null, cust)).data?.error === "hold_expired", "payment after 30 minutes is refused");
ok((await call("GET", "/orders", null, cust)).data.find((o) => o.id === o2.data.id).status === "cancelled" && await stock("halva", "kg") === before, "the order is cancelled and the halva is back on sale");

// 5. Late Telegram payment is declined at pre-check
const o3 = await order([{ productId: "halva", variant: "kg", qty: 1 }], "uzum");
sql(`UPDATE orders SET created_at = datetime('now', '-40 minutes') WHERE id = '${o3.data.id}'`);
await hook({ pre_checkout_query: { id: "pq-late", from: { id: 8201, first_name: "M" }, invoice_payload: o3.data.id, total_amount: o3.data.total * 100, currency: "UZS" } });
ok((await call("GET", `/admin/payments?order=${o3.data.id}`, null, admin)).data.events.some((e) => e.type === "precheckout_declined"), "Telegram's pre-check is declined after the hold");

// 6. Finance report
const sup = await login(8210, "Robiya");
await call("POST", "/provider/apply", { name: "Robiya Tortlari", phone: "+998 90 777 66 55", regions: ["tashkent"] }, sup);
await call("POST", "/admin/suppliers/s-8210/approve", null, admin);
const own = await login(8210, "Robiya");
await call("PUT", "/provider/payout", { method: "click", details: { holder: "Robiya", phone: "+998 90 777 66 55" } }, own);
const prod = (await submitProduct(call, own, { name: "Robiya torti", price: 200000 })).data.id;
await call("POST", `/admin/products/${prod}/approve`, null, admin);
const o4 = await order([{ productId: prod, variant: "whole", qty: 2 }]);
await call("POST", `/orders/${o4.data.id}/demo-pay`, null, cust);
await call("POST", `/admin/orders/${o4.data.id}/refund`, { lines: [{ productId: prod, variant: "whole", qty: 1 }], reason: "Bitta tort shikastlangan" }, admin);
const rep = (await call("GET", "/admin/finance", null, admin)).data;
const row = rep.suppliers.find((s) => s.supplier_id === "s-8210");
ok(row && row.sales === 200000 && row.commission + row.owner_fee + row.payable === 200000, "supplier row: 400 000 sold − 200 000 refunded = 200 000, split exactly", JSON.stringify(row));
ok(row.pending === row.payable && row.paid_out === 0, "nothing paid out yet: all of it is still owed");
ok(rep.currency === "UZS" && rep.payments.gross >= 400000 && rep.payments.refunded >= 200000, "period totals include the payment and the refund");
ok((await call("GET", "/admin/finance?from=2026-12-20&to=2026-12-01", null, admin)).data?.error === "bad_period", "a reversed period is refused");
ok((await call("GET", "/admin/finance", null, cust)).status === 403, "only admins see finance");

console.log(failed ? `\n${failed} FAILED` : "\nAll payment checks passed");
process.exit(failed ? 1 : 0);
