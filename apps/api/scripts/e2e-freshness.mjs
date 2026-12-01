// Freshness: best-before per fridge load, expired stock hidden, reminders to suppliers.
// Run against local `wrangler dev`: node scripts/e2e-freshness.mjs
import { execFileSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";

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
/** Simulate time passing by editing the local database directly (test only). */
const sql = (q) => execFileSync("npx", ["wrangler", "d1", "execute", "cakeout", "--local", "--command", q], { stdio: "pipe" });
const P = "tsh-amir";
const stockRow = async (pid, v) => (await call("GET", `/stock?point=${P}`)).data.find((r) => r.product_id === pid && r.variant === v);
const hoursFromNow = (iso) => (new Date(iso.replace(" ", "T") + "Z") - Date.now()) / 3600_000;

const admin = (await call("POST", "/auth/dev", { id: 1001, first_name: "Admin" })).data.token;
const cust = await login(7401, "Nodira");

// 1. Demo stock got dates from each product's shelf life
const nap = await stockRow("napoleon", "portion");
ok(nap && Math.abs(hoursFromNow(nap.best_before) - 72) < 1, "Napoleon portions are fresh for ~72 h (cake shelf life)", JSON.stringify(nap));
const halva = await stockRow("halva", "kg");
ok(halva && Math.abs(hoursFromNow(halva.best_before) - 480) < 1, "halva by weight is fresh for ~20 days", JSON.stringify(halva));

// 2. Expired load disappears from sale
sql(`UPDATE point_stock SET best_before = datetime('now', '-1 hour') WHERE point_id = '${P}' AND product_id = 'napoleon' AND variant = 'portion'`);
ok(!(await stockRow("napoleon", "portion")), "expired Napoleon portions are hidden from customers");
const o = await call("POST", "/orders", { pointId: P, payMethod: "click", items: [{ productId: "napoleon", variant: "portion", qty: 1 }] }, cust);
ok(o.status === 409 && /out_of_stock/.test(o.data?.error), "expired portions can't be ordered", JSON.stringify(o.data));
ok((await call("POST", "/orders", { pointId: P, payMethod: "click", items: [{ productId: "napoleon", variant: "whole", qty: 1 }] }, cust)).status === 201, "made-to-order whole cake is still orderable");

// 3. Reminders: expired once, "soon" once
sql(`UPDATE point_stock SET best_before = datetime('now', '+1 hour') WHERE point_id = '${P}' AND product_id = 'medovik' AND variant = 'portion'`);
ok((await call("POST", "/admin/freshness/check", null, cust)).status === 403, "only admins can run the check by hand");
const r1 = (await call("POST", "/admin/freshness/check", null, admin)).data;
ok(r1.expired >= 1 && r1.soon >= 1, "check finds the expired load and the one expiring within 3 h", JSON.stringify(r1));
const r2 = (await call("POST", "/admin/freshness/check", null, admin)).data;
ok(r2.expired === 0 && r2.soon === 0, "each reminder is sent only once", JSON.stringify(r2));
ok(!!(await stockRow("medovik", "portion")), "expiring-soon stock is still on sale");

// 4. Partner reloads / sets dates
const sup = await login(7410, "Shahlo");
await call("POST", "/provider/apply", { name: "Shahlo Sweets", phone: "+998 90 444 55 66", regions: ["tashkent"] }, sup);
await call("POST", "/admin/suppliers/s-7410/approve", null, admin);
const t2 = await login(7410, "Shahlo");
await call("PUT", "/provider/payout", { method: "payme", details: { holder: "Shahlo", phone: "+998 90 444 55 66" } }, t2);
const ph = await (await fetch(API + "/provider/photos", { method: "POST", headers: { "content-type": "image/jpeg", authorization: `Bearer ${t2}` }, body: (() => { const b = new Uint8Array(2048); b.set([0xff, 0xd8, 0xff, 0xe0]); return b; })() })).json();
const base = { category: "desserts", price: 40000, name: { uz: "Panna kotta" }, description: { uz: "Qaymoqli panna kotta, rezavor sous bilan." }, weight: "150 g", photos: [ph.ref],
  composition: { ingredients: { uz: "Qaymoq, shakar, jelatin" }, allergens: ["milk"], weightG: 150, portions: 1 } };
ok((await call("POST", "/provider/products", { ...base, shelf_hours: 0 }, t2)).data?.error === "bad_shelf_hours", "shelf life must be at least 1 hour");
const np = await call("POST", "/provider/products", { ...base, shelf_hours: 36 }, t2);
await call("POST", `/admin/products/${np.data.id}/approve`, null, admin);
const put1 = await call("PUT", "/provider/stock", { pointId: P, productId: np.data.id, variant: "whole", qty: 6 }, t2);
ok(put1.status === 200 && Math.abs(hoursFromNow(put1.data.bestBefore) - 36) < 0.1, "loading without a date uses the product's shelf life (36 h)", JSON.stringify(put1.data));
const put2 = await call("PUT", "/provider/stock", { pointId: P, productId: np.data.id, variant: "whole", qty: 5 }, t2);
ok(put2.data.bestBefore === put1.data.bestBefore, "recounting keeps the same best-before");
ok((await call("PUT", "/provider/stock", { pointId: P, productId: np.data.id, variant: "whole", qty: 5, bestBefore: new Date(Date.now() - 3600_000).toISOString() }, t2)).data?.error === "bad_best_before", "a date in the past is refused");
ok((await call("PUT", "/provider/stock", { pointId: P, productId: np.data.id, variant: "whole", qty: 5, bestBefore: new Date(Date.now() + 100 * 86400_000).toISOString() }, t2)).data?.error === "bad_best_before", "a date beyond 90 days is refused");
const when = new Date(Date.now() + 20 * 3600_000); when.setSeconds(0, 0);
const put3 = await call("PUT", "/provider/stock", { pointId: P, productId: np.data.id, variant: "whole", qty: 5, bestBefore: when.toISOString() }, t2);
ok(put3.status === 200 && Math.abs(hoursFromNow(put3.data.bestBefore) - 20) < 0.05, "partner can set an exact best-before", JSON.stringify(put3.data));
const st = (await call("GET", "/provider/stock", null, t2)).data.find((r) => r.product_id === np.data.id);
ok(st && st.expired === 0 && st.best_before === put3.data.bestBefore, "partner sees the date and that it's fresh");

// 5. Expired → reminder → fresh reload resets reminders
sql(`UPDATE point_stock SET best_before = datetime('now', '-5 minutes') WHERE product_id = '${np.data.id}'`);
ok(((await call("GET", "/provider/stock", null, t2)).data.find((r) => r.product_id === np.data.id)).expired === 1, "partner sees the load as expired");
ok((await call("POST", "/admin/freshness/check", null, admin)).data.expired === 1, "expired reminder sent for the partner's load");
await call("PUT", "/provider/stock", { pointId: P, productId: np.data.id, variant: "whole", qty: 0 }, t2);
ok(!(await stockRow(np.data.id, "whole")), "partner marks the expired items as collected (0 left)");
const put4 = await call("PUT", "/provider/stock", { pointId: P, productId: np.data.id, variant: "whole", qty: 4 }, t2);
ok(Math.abs(hoursFromNow(put4.data.bestBefore) - 36) < 0.1 && (await stockRow(np.data.id, "whole"))?.qty === 4, "fresh reload gets a new date and is on sale again");
sql(`UPDATE point_stock SET best_before = datetime('now', '+30 minutes') WHERE product_id = '${np.data.id}'`);
ok((await call("POST", "/admin/freshness/check", null, admin)).data.soon === 1, "reminders start over for the new load");

console.log(failed ? `\n${failed} FAILED` : "\nAll freshness checks passed");
process.exit(failed ? 1 : 0);
