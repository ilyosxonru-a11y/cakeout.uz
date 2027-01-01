// The staging site's helpers: the extra sample catalog, fridges that are never empty, orders that move on by themselves.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const API = process.env.API ?? "http://127.0.0.1:8787";
let failed = 0;
const ok = (cond, msg, extra = "") => { console.log(`${cond ? "✓" : "✗"} ${msg}${cond ? "" : "  " + extra}`); if (!cond) failed++; };
async function call(method, path, body, token) {
  const res = await fetch(API + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch {}
  return { status: res.status, data };
}
const d1 = (...a) => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "cakeout", "--local", "--json", ...a], { stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26 }).toString())[0].results;
const sql = (q) => d1("--command", q);
const kinds = async () => { const { data } = await call("GET", "/stock"); return Object.values(Object.groupBy(data, (x) => x.point_id)).map((r) => new Set(r.map((x) => x.product_id)).size); };

// 1. Catalog
const before = sql(`SELECT id, price FROM products ORDER BY id`);
sql(`UPDATE point_stock SET qty = 40 WHERE point_id = 'tsh-amir' AND product_id = 'eclairs'`);
writeFileSync("catalog.sql", execFileSync(process.execPath, ["scripts/test-catalog.mjs"]));
d1("--file", "catalog.sql");
sql(`UPDATE products SET price = 999000, active = 0 WHERE id = 'fraisier'`); // someone edits a sample on the test site
d1("--file", "catalog.sql"); // every deploy runs it again
const edited = sql(`SELECT price, active FROM products WHERE id = 'fraisier'`)[0];
ok(edited.price === 999000 && edited.active === 0, "a sample changed on the test site keeps the change after the next deploy");
const after = new Map(sql(`SELECT id, price FROM products`).map((p) => [p.id, p.price]));
ok(after.size === before.length + 25, "25 sample products are added once, even when it runs twice", String(after.size));
ok(before.every((p) => after.get(p.id) === p.price), "products that were there keep their price");
ok(sql(`SELECT qty FROM point_stock WHERE point_id = 'tsh-amir' AND product_id = 'eclairs'`)[0].qty === 40, "filling up never lowers what is in a fridge");
const n = await kinds();
ok(n.length === sql(`SELECT COUNT(*) AS n FROM points WHERE active = 1`)[0].n && n.every((x) => x > 10), "every fridge has more than 10 kinds ready", n.join(", "));
const items = (await call("GET", `/catalog?fresh=${Date.now()}`)).data.products.filter((p) => p.photos?.length);
ok(items.every((p) => p.name.uz && p.name.ru && p.name.en), "every product has a name in three languages");

// 2. Orders
const cust = (await call("POST", "/auth/guest")).data.token;
const mine = async (id) => (await call("GET", "/orders", null, cust)).data.find((o) => o.id === id);
const buy = async (productId, variant) => { const r = await call("POST", "/orders", { pointId: "smk-univ", payMethod: "click", items: [{ productId, variant, qty: 1 }] }, cust); await call("POST", `/orders/${r.data.id}/demo-pay`, null, cust); return r.data.id; };
const older = (id, s) => sql(`UPDATE orders SET paid_at = datetime('now', '-${s} seconds') WHERE id = '${id}'`);
const slice = await mine(await buy("chocolate-cake", "portion"));
ok(slice.status === "ready" && !!slice.cell && !!slice.pickup_code, "a slice from the fridge is ready with its door and code right after paying", slice.status);
const id = await buy("chocolate-cake", "whole");
ok((await mine(id)).status === "paid", "a cake to bake starts as paid");
older(id, 15);
ok((await mine(id)).status === "preparing", "…is being baked a little later");
older(id, 40);
const done = await mine(id);
ok(done.status === "ready" && !!done.cell && done.cell !== slice.cell, "…and is then ready behind another door", JSON.stringify([done.status, done.cell]));
await call("POST", `/orders/${id}/demo-door`, { action: "open" }, cust);
await call("POST", `/orders/${id}/demo-door`, { action: "close" }, cust);
ok((await mine(id)).status === "picked_up", "it can be collected");
sql(`UPDATE compartments SET state = 'loaded' WHERE point_id = 'smk-univ'`);
const extra = await mine(await buy("brownie", "whole"));
ok(extra.status === "ready" && !!extra.cell, "a fridge whose doors are all taken gets more doors", JSON.stringify([extra.status, extra.cell]));

console.log(failed ? `\n${failed} FAILED` : "\nTest site helpers: all good");
process.exit(failed ? 1 : 0);
