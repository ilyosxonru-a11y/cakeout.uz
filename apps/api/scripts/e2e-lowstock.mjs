// Low-stock alerts: once per drop after paid orders; re-armed by restocks, cancels and refunds.
// Run against local `wrangler dev`: node scripts/e2e-lowstock.mjs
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
const admin = (await call("POST", "/auth/dev", { id: 1001, first_name: "Admin" })).data.token;
const cust = await login(7601, "Sevara");
const P = "tsh-yunusobod";

// A partner with a ready-made product (not made to order, so it lives in the fridge)
const sup = await login(7610, "Gulchehra");
await call("POST", "/provider/apply", { name: "Gulchehra Desserts", phone: "+998 90 123 00 11", regions: ["tashkent"] }, sup);
await call("POST", "/admin/suppliers/s-7610/approve", null, admin);
const t2 = await login(7610, "Gulchehra");
await call("PUT", "/provider/payout", { method: "click", details: { holder: "Gulchehra", phone: "+998 90 123 00 11" } }, t2);
const prod = (await submitProduct(call, t2, { name: "Trubochka", price: 20000, category: "desserts" })).data.id;
await call("PATCH", `/provider/products/${prod}`, { preorder: false }, t2);
await call("POST", `/admin/products/${prod}/approve`, null, admin);
await call("PUT", "/provider/stock", { pointId: P, productId: prod, variant: "whole", qty: 5 }, t2);
const row = async (pid = prod, v = "whole") => (await call("GET", "/provider/stock", null, t2)).data.find((r) => r.point_id === P && r.product_id === pid && r.variant === v);
const buy = async (qty, pid = prod, variant = "whole", pay = true) => {
  const o = (await call("POST", "/orders", { pointId: P, payMethod: "click", items: [{ productId: pid, variant, qty }] }, cust)).data;
  if (pay) await call("POST", `/orders/${o.id}/demo-pay`, null, cust);
  return o;
};

// 1. Limits
ok(JSON.stringify((await call("GET", "/provider/low-stock", null, t2)).data) === JSON.stringify({ whole: 1, portion: 3, kgG: 500 }), "default warning levels: 1 whole, 3 portions, 500 g");
ok((await call("PUT", "/provider/low-stock", { whole: -1, portion: 3, kgG: 500 }, t2)).data?.error === "bad_limits", "invalid levels are refused");
ok((await call("GET", "/provider/low-stock", null, cust)).status === 403, "customers can't see partner settings");

// 2. Alerts fire once per drop, only after payment
await buy(3);
ok((await row()).qty === 2 && (await row()).low_notified === 0, "5 → 2 left: above the level, no alert");
await buy(1, prod, "whole", false);
ok((await row()).qty === 1 && (await row()).low_notified === 0, "unpaid order holds stock but sends no alert");
const o4 = await buy(1, prod, "whole", false);
await call("POST", `/orders/${o4.id}/cancel`, null, cust);
await call("POST", `/orders/${(await call("GET", "/orders", null, cust)).data.find((o) => o.status === "awaiting_payment").id}/demo-pay`, null, cust);
ok((await row()).qty === 1 && (await row()).low_notified === 1, "paying the order that left 1 → 'low' alert");
await buy(1);
ok((await row()).qty === 0 && (await row()).low_notified === 2, "last one sold → 'sold out' alert");
const list = (await call("GET", "/admin/low-stock", null, admin)).data;
ok(list.some((r) => r.product_id === prod && r.point_id === P && r.qty === 0 && r.supplier === "Gulchehra Desserts"), "admin sees it in 'running low'");
ok((await call("GET", "/admin/low-stock", null, t2)).status === 403, "only admins see the list");

// 3. Restock re-arms; manual low setting doesn't alert
await call("PUT", "/provider/stock", { pointId: P, productId: prod, variant: "whole", qty: 6 }, t2);
ok((await row()).low_notified === 0, "restocking to 6 re-arms the alert");
ok(!(await call("GET", "/admin/low-stock", null, admin)).data.some((r) => r.product_id === prod && r.point_id === P), "no longer listed as low");
await call("PUT", "/provider/low-stock", { whole: 3, portion: 3, kgG: 500 }, t2);
const o5 = await buy(3);
ok((await row()).qty === 3 && (await row()).low_notified === 1, "with level 3: 6 → 3 left sends 'low'");

// 4. Refund back into the fridge re-arms
const rf = await call("POST", `/admin/orders/${o5.id}/refund`, { lines: [{ productId: prod, variant: "whole", qty: 2 }], reason: "Mijoz voz kechdi", restock: true }, admin);
ok(rf.status === 200 && (await row()).qty === 5 && (await row()).low_notified === 0, "refund puts 2 back (5 left) and re-arms the alert");
await call("PUT", "/provider/stock", { pointId: P, productId: prod, variant: "whole", qty: 2 }, t2);
ok((await row()).low_notified === 1, "partner setting a low number themselves doesn't get an alert for it");

// 5. By weight
const g0 = (await call("GET", `/stock?point=${P}`)).data.find((r) => r.product_id === "halva" && r.variant === "kg").qty;
await buy(Math.floor((g0 - 400) / 100), "halva", "kg");
const hl = (await call("GET", "/admin/low-stock", null, admin)).data.find((r) => r.product_id === "halva" && r.point_id === P && r.variant === "kg");
ok(hl && hl.qty <= 500, `halva down to ${hl?.qty} g → listed as low (level 500 g)`);

console.log(failed ? `\n${failed} FAILED` : "\nAll low-stock checks passed");
process.exit(failed ? 1 : 0);
