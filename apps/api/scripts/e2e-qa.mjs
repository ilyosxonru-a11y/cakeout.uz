// QA scenarios from the launch checklist that other suites don't already cover (see docs/TESTING.md for the full map):
// last-item race, supplier isolation, uncollected orders, other customers' orders, CORS + headers, input limits,
// the daily wrong-code cap.
import { execFileSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { submitProduct } from "./helpers.mjs";

const API = process.env.API ?? "http://127.0.0.1:8787";
const BOT_TOKEN = "111111:LOCAL-TEST-TOKEN-not-real";
let failed = 0;
const ok = (cond, msg, extra = "") => { console.log(`${cond ? "✓" : "✗"} ${msg}${cond ? "" : "  " + extra}`); if (!cond) failed++; };
async function call(method, path, body, token, headers = {}) {
  const res = await fetch(API + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch {}
  return { status: res.status, data, headers: res.headers };
}
function widget(id, first_name) {
  const f = { id, first_name, auth_date: Math.floor(Date.now() / 1000) };
  const check = Object.keys(f).sort().map((k) => `${k}=${f[k]}`).join("\n");
  return { ...f, hash: createHmac("sha256", createHash("sha256").update(BOT_TOKEN).digest()).update(check).digest("hex") };
}
const login = async (id, n) => (await call("POST", "/auth/telegram", widget(id, n))).data.token;
const sql = (q) => execFileSync("npx", ["wrangler", "d1", "execute", "cakeout", "--local", "--command", q], { stdio: "pipe" });
const admin = (await call("POST", "/auth/dev", { id: 1001, first_name: "Admin" })).data.token;
const P = "tsh-yunusobod";

async function supplier(id, name) {
  const t = await login(id, name);
  await call("POST", "/provider/apply", { name, phone: "+998 90 100 20 30", regions: ["tashkent"] }, t);
  await call("POST", `/admin/suppliers/s-${id}/approve`, null, admin);
  const o = await login(id, name);
  await call("PUT", "/provider/payout", { method: "click", details: { holder: name, phone: "+998 90 100 20 30" } }, o);
  const prod = (await submitProduct(call, o, { name: `${name} torti`, price: 90000, category: "desserts" })).data.id;
  await call("PATCH", `/provider/products/${prod}`, { preorder: false }, o);
  await call("POST", `/admin/products/${prod}/approve`, null, admin);
  return { t: o, prod };
}

// 1. Five customers try to buy the last item at the same moment
const A = await supplier(8610, "Aziza");
await call("PUT", "/provider/stock", { pointId: P, productId: A.prod, variant: "whole", qty: 1 }, A.t);
const buyers = await Promise.all([8601, 8602, 8603, 8604, 8605].map((id) => login(id, `Buyer ${id}`)));
const race = await Promise.all(buyers.map((t) => call("POST", "/orders", { pointId: P, payMethod: "click", items: [{ productId: A.prod, variant: "whole", qty: 1 }] }, t)));
ok(race.filter((r) => r.status === 201).length === 1 && race.filter((r) => r.data?.error?.startsWith("out_of_stock")).length === 4, "last item: exactly one of five simultaneous orders wins, four get 'out of stock'", race.map((r) => r.status).join(","));
ok(((await call("GET", `/stock?point=${P}`)).data.find((r) => r.product_id === A.prod)?.qty ?? 0) === 0, "stock never goes below zero");

// 2. Suppliers can't touch each other's things
const B = await supplier(8620, "Bahor");
ok((await call("PATCH", `/provider/products/${B.prod}`, { price: 1 }, A.t)).status === 404, "supplier A can't edit supplier B's product");
ok((await call("PUT", "/provider/stock", { pointId: P, productId: B.prod, variant: "whole", qty: 50 }, A.t)).status === 404, "…or load B's product into a fridge");
const win = race.find((r) => r.status === 201).data;
await call("POST", `/orders/${win.id}/demo-pay`, null, buyers[race.indexOf(race.find((r) => r.status === 201))]);
ok((await call("PATCH", `/provider/orders/${win.id}`, { status: "rejected" }, B.t)).status !== 200, "…or reject A's order");
ok(!(await call("GET", "/provider/orders", null, B.t)).data.some((l) => l.id === win.id), "…or even see it");
const doc = await fetch(`${API}/provider/documents?kind=license`, { method: "POST", headers: { "content-type": "application/pdf", authorization: `Bearer ${B.t}` }, body: new Uint8Array(3000) }).then((r) => r.json());
ok((await fetch(`${API}/documents/${doc.id}/file`, { headers: { authorization: `Bearer ${A.t}` } })).status === 404, "…or open B's documents");

// 3. Customers can't touch each other's orders
const other = buyers.find((_, i) => race[i].status !== 201);
ok(!(await call("GET", "/orders", null, other)).data.some((o) => o.id === win.id), "a customer never sees someone else's order");
ok((await call("POST", `/orders/${win.id}/cancel`, null, other)).status === 404, "…and can't cancel it");

// 4. Order left in the fridge after the code expired
const ld = (await call("POST", "/operator/load", { orderId: win.id }, admin)).data;
await call("POST", "/locker/events", { pointId: P, type: "door_closed", compartmentId: ld.compartmentId }, admin);
sql(`UPDATE pickup_credentials SET expires_at = datetime('now', '-1 hour') WHERE order_id = '${win.id}'`);
ok((await call("POST", "/admin/lockers/watch", null, admin)).data.uncollected >= 1, "uncollected order with an expired code alerts staff");
ok((await call("POST", "/admin/lockers/watch", null, admin)).data.uncollected === 0, "…once");
ok((await call("POST", `/admin/orders/${win.id}/pickup/reissue`, null, admin)).status === 200, "admin can give the customer a new code");

// 5. Browser security: CORS and headers
const pre = await fetch(`${API}/orders`, { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "POST" } });
ok(pre.headers.get("access-control-allow-origin") !== "https://evil.example", "other websites can't call the API from a browser");
const h = await call("GET", "/health");
ok(h.headers.get("x-content-type-options") === "nosniff" && h.headers.get("x-frame-options") === "DENY" && h.headers.get("referrer-policy") === "no-referrer", "security headers on API responses");

// 5b. The public catalog must never carry owner, payout, contract or invite data
await call("PUT", "/admin/points/tsh-amir/owner", { name: "Maxfiy Egasi", tgId: 8699, method: "bank", details: { holder: "Maxfiy Egasi", account: "20208000555544443333", mfo: "00014", inn: "987654321" } }, admin);
const invite = JSON.stringify((await call("POST", "/admin/points/tsh-amir/invite", null, admin)).data).match(/own_([a-z0-9]{10,32})/)?.[1];
const pub = await (await fetch(`${API}/catalog`)).text();
const allowed = { points: "address,cells,hours,id,is_demo,kind,lat,lng,name,region_id", suppliers: "closed,cutoff_hour,days_off,id,name,orders_count,rating,regions", regions: "id,name" };
ok(!!invite && !pub.includes(invite), "a fridge owner's invite code is not in the public catalog", String(invite));
ok(!["Maxfiy", "20208000555544443333", "987654321", "8699"].some((x) => pub.includes(x)), "…nor their name, account or Telegram id");
ok(Object.entries(allowed).every(([k, v]) => JSON.parse(pub)[k].every((r) => Object.keys(r).sort().join(",") === v)), "the public catalog has exactly the allowed columns", JSON.stringify(Object.keys(JSON.parse(pub).points[0])));

// 6. Input limits
ok((await call("POST", "/provider/products", { category: "cakes", price: 1000, name: { uz: "x".repeat(500) }, description: { uz: "Juda uzun nomli test mahsuloti." }, photos: ["ph_aaaaaaaaaaaaaaaa"], composition: { ingredients: { uz: "un" }, allergens: [], weightG: 100, portions: 1 } }, A.t)).data?.error === "text_too_long", "over-long product texts are refused");
ok((await call("POST", "/orders", { pointId: P, payMethod: "click", items: Array.from({ length: 31 }, () => ({ productId: "eclairs", qty: 1 })) }, other)).data?.error === "empty_cart", "carts over 30 lines are refused");

// 7. Daily cap on wrong codes at one fridge
const day = Math.floor(Date.now() / 1000 / 86400) * 86400;
sql(`INSERT OR REPLACE INTO rate_limits (key, window_start, count) VALUES ('scan-fail-day:bxr-labi', ${day}, 40)`);
ok((await call("POST", "/locker/scan", { pointId: "bxr-labi", code: "123456" }, admin)).data.reason === "too_many_attempts_today", "after 40 wrong codes in a day the reader stops until tomorrow");

console.log(failed ? `\n${failed} FAILED` : "\nAll QA checks passed");
process.exit(failed ? 1 : 0);
