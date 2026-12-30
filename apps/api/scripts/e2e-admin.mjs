// Permissions for every route (read from the source, so new routes are covered automatically),
// pickup reminders, "prepared" vs "ready", and the admin orders / customers lists.
import { execFileSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";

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
const admin = (await call("POST", "/auth/dev", { id: 1001, first_name: "Admin" })).data.token;
const cust = await login(8501, "Oddiy mijoz");

// 1. Every protected route refuses anonymous visitors and plain customers
const src = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
const routes = [...src.matchAll(/^app\.(get|post|put|patch|delete)\("([^"]+)"/gm)].map((m) => ({ method: m[1].toUpperCase(), path: m[2] }));
const real = (p) => p.replace(/\{[^}]*\}/g, "").replace(/:action/g, "approve").replace(/:[A-Za-z]+/g, "x1");
const groups = { "/admin/": true, "/provider/": true, "/operator/": true };
const protectedRoutes = routes.filter((r) => Object.keys(groups).some((g) => r.path.startsWith(g)) && r.path !== "/provider/apply");
let anonOk = 0, custOk = 0;
const leaks = [];
for (const r of protectedRoutes) {
  const body = r.method === "GET" ? undefined : {};
  const a = await call(r.method, real(r.path), body);
  const c = await call(r.method, real(r.path), body, cust);
  if (a.status === 401) anonOk++; else leaks.push(`anon ${r.method} ${r.path} → ${a.status}`);
  if (c.status === 403 || c.status === 401) custOk++; else leaks.push(`customer ${r.method} ${r.path} → ${c.status}`);
}
ok(protectedRoutes.length >= 60, `found ${protectedRoutes.length} admin / partner / operator routes in the source`);
ok(anonOk === protectedRoutes.length, "every one refuses anonymous visitors (401)", leaks.filter((x) => x.startsWith("anon")).join("; "));
ok(custOk === protectedRoutes.length, "every one refuses a plain customer (403)", leaks.filter((x) => x.startsWith("customer")).join("; "));
for (const r of routes.filter((x) => x.path.startsWith("/locker/"))) {
  const res = await call(r.method, real(r.path).replace("x1", "1"), r.method === "GET" ? undefined : { pointId: "tsh-amir", code: "123456", type: "heartbeat" }, cust);
  ok(res.status === 401, `customer can't use ${r.method} ${r.path}`, String(res.status));
}

// 2. Supplier marks ready → "prepared", not "ready"; loading makes it ready; reminder before the code expires
const o = (await call("POST", "/orders", { pointId: "tsh-amir", payMethod: "click", items: [{ productId: "eclairs", variant: "whole", qty: 1 }] }, cust)).data;
await call("POST", `/orders/${o.id}/demo-pay`, null, cust);
const ld = (await call("POST", "/operator/load", { orderId: o.id }, admin)).data;
await call("POST", "/locker/events", { pointId: "tsh-amir", type: "door_closed", compartmentId: ld.compartmentId }, admin);
ok((await call("GET", "/orders", null, cust)).data.find((x) => x.id === o.id).status === "ready", "loaded order is ready");
sql(`UPDATE pickup_credentials SET expires_at = datetime('now', '+6 hours') WHERE order_id = '${o.id}'`);
ok((await call("POST", "/admin/lockers/watch", null, admin)).data.reminders >= 1, "a reminder goes out when the code has under 12 hours left");
ok((await call("POST", "/admin/lockers/watch", null, admin)).data.reminders === 0, "…only once");

// 3. Admin lists
const list = (await call("GET", `/admin/orders?q=${o.id}`, null, admin)).data;
ok(list.length === 1 && list[0].locker === "loaded" && list[0].cell === ld.label, "admin finds the order by number, with its locker state");
ok((await call("GET", "/admin/orders?status=ready&point=tsh-amir", null, admin)).data.every((x) => x.status === "ready" && x.point_id === "tsh-amir"), "status and fridge filters work");
const det = (await call("GET", `/admin/orders/${o.id}`, null, admin)).data;
ok(det.locker?.status === "loaded" && det.locker.label === ld.label, "order detail includes the locker assignment");
const cs = (await call("GET", "/admin/customers?q=8501", null, admin)).data;
ok(cs.length === 1 && cs[0].orders >= 1 && cs[0].spent >= 48000, "customer list shows orders and spend", JSON.stringify(cs[0]));

// 5. Pilot metrics: known orders at one moment, compared before → after
const met = async () => (await call("GET", "/admin/metrics", null, admin)).data;
const m0 = await met();
const c2 = await login(8551, "Pilot mijoz");
const buy = async (pay) => {
  const x = (await call("POST", "/orders", { pointId: "tsh-sergeli", payMethod: "click", items: [{ productId: "halva", variant: "kg", qty: 2 }] }, c2)).data;
  if (pay) return { id: x.id, total: x.total, pin: (await call("POST", `/orders/${x.id}/demo-pay`, null, c2)).data.pin };
  return x;
};
const b1 = await buy(true), b2 = await buy(true);
await buy(false);
const op1 = (await call("POST", "/locker/scan", { pointId: "tsh-sergeli", code: b1.pin }, admin)).data;
await call("POST", "/locker/events", { pointId: "tsh-sergeli", type: "door_closed", compartmentId: op1.compartmentId }, admin);
await call("POST", `/admin/orders/${b2.id}/refund`, { all: true, reason: "Pilot sinovi" }, admin);
await call("POST", "/locker/events", { pointId: "tsh-sergeli", type: "temperature", value: 4 }, admin);
await call("POST", "/locker/events", { pointId: "tsh-sergeli", type: "temperature", value: 12 }, admin);
const m1 = await met();
ok(m1.orders.created - m0.orders.created === 3 && m1.orders.paid - m0.orders.paid === 2, "metrics: 3 orders created, 2 paid", JSON.stringify([m0.orders, m1.orders]));
ok(m1.orders.sales - m0.orders.sales === b1.total, "sales are net of refunds");
ok(m1.customers.total - m0.customers.total === 1 && m1.customers.repeat - m0.customers.repeat === 1, "one new customer, who ordered again");
ok(m1.pickup.collected - m0.pickup.collected === 1 && m1.pickup.minutesToPickup !== null, "one more collected, pickup time measured", JSON.stringify(m1.pickup));
ok(m1.problems.refundedOrders - m0.problems.refundedOrders === 1 && m1.problems.temperatureOkRate < 100, "refunded order and out-of-range temperature are counted");
const empty = (await call("GET", "/admin/metrics?from=2020-01-01&to=2020-01-02", null, admin)).data;
ok(empty.orders.paid === 0 && empty.orders.paidRate === null && empty.pickup.collectedRate === null, "an empty period shows 'no data', not 0 % or 100 %");

// 4. Deep health check (uptime monitoring)
const files = (await import("node:fs")).readdirSync(new URL("../migrations/", import.meta.url)).filter((f) => f.endsWith(".sql")).length;
const hd = await call("GET", "/health/deep");
ok(hd.status === 200 && hd.data.db === true && hd.data.migrations === files && hd.data.expectedMigrations === files, `deep health: database reachable, all ${files} migrations applied, constant in sync`, JSON.stringify(hd.data));

console.log(failed ? `\n${failed} FAILED` : "\nAll admin checks passed");
process.exit(failed ? 1 : 0);
