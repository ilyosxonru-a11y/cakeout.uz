// The test site's sample bakery: a tester joins with one tap, made-up customers order, collect, rate and buy from its doors,
// and a cake ordered in the customer app waits until the tester bakes it and puts it behind a door.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { uploadPhoto } from "./helpers.mjs";

const API = process.env.API ?? "http://127.0.0.1:8787";
let failed = 0;
const ok = (cond, msg, extra = "") => { console.log(`${cond ? "✓" : "✗"} ${msg}${cond ? "" : "  " + (typeof extra === "string" ? extra : JSON.stringify(extra))}`); if (!cond) failed++; };
async function call(method, path, body, token) {
  const res = await fetch(API + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch {}
  return { status: res.status, data };
}
const d1 = (...a) => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "cakeout", "--local", "--json", ...a], { stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26 }).toString())[0].results;
const sql = (q) => d1("--command", q);
writeFileSync("catalog.sql", execFileSync(process.execPath, ["scripts/test-catalog.mjs"]));
d1("--file", "catalog.sql");

// 1. Joining
const me = (await call("POST", "/auth/guest")).data.token;
ok((await call("GET", "/provider/home", null, me)).status === 403, "a guest has no bakery yet");
ok((await call("POST", "/provider/test-bakery", {}, me)).status === 200, "one tap joins the sample bakery");
const who = (await call("GET", "/me", null, me)).data;
ok(who.supplier?.id === "test-tort-studio" && who.supplier.payout_details === undefined, "…as its owner", who);
const home = async () => (await call("GET", "/provider/home", null, me)).data;
const h = await home();
ok(h.bakery.test === true && h.bakery.rating > 4 && h.bakery.customers > 5, "it has ratings and customers", h.bakery);
const due = h.open.filter((l) => l.due === h.tomorrow);
ok(due.filter((l) => l.supplier_status === "accepted").length >= 3 && due.some((l) => l.supplier_status === "ready"), "there are cakes to bake and cakes to bring for tomorrow", h.open.map((l) => [l.due, l.supplier_status]));
ok(h.done.length >= 10 && h.done.some((l) => l.rating === 5), "collected orders with ratings", h.done.length);
ok(h.items.filter((i) => i.status === "for_sale").length === 6 && h.items.some((i) => i.status === "take_out"), "items for sale behind doors, and one that has expired", h.items.map((i) => i.status));
ok(h.fridges.some((f) => f.refill > 0), "what sold yesterday is suggested again", h.fridges.map((f) => f.refill));
const s = (await call("GET", "/provider/sales", null, me)).data;
ok(s.days.slice(0, 6).every((d) => d.net > 0) && s.best.length >= 3 && s.cakeout === s.fridge && s.sales === s.net + s.cakeout + s.fridge, "a week of sales for the money page", s.days);
const n = sql(`SELECT (SELECT COUNT(*) FROM orders) AS o, (SELECT COUNT(*) FROM order_splits) AS s, (SELECT COUNT(*) FROM door_items) AS d`)[0];
await call("POST", "/provider/test-bakery", {}, me);
ok(JSON.stringify(sql(`SELECT (SELECT COUNT(*) FROM orders) AS o, (SELECT COUNT(*) FROM order_splits) AS s, (SELECT COUNT(*) FROM door_items) AS d`)[0]) === JSON.stringify(n), "joining again adds nothing twice");
ok(sql(`SELECT COUNT(*) AS n FROM compartments c WHERE c.state = 'loaded' AND NOT EXISTS (SELECT 1 FROM door_items d WHERE d.compartment_id = c.id AND d.status IN ('for_sale', 'take_out', 'held'))`)[0].n === 0, "every full door has an item behind it");
ok((await call("PUT", "/provider/payout", { method: "click", details: { holder: "Test", phone: "+998 90 000 00 00" } }, me)).data.error === "sample_bakery", "nobody can put a real account into the shared bakery");
await call("POST", "/provider/test-bakery", {}, (await call("POST", "/auth/guest")).data.token); // another tester
const helper = (await call("POST", "/auth/guest")).data.token;
await call("POST", "/staff/claim", { code: (await call("POST", "/provider/staff/invites", null, me)).data.code }, helper);
const hw = (await call("GET", "/me", null, helper)).data, team = (await call("GET", "/provider/staff", null, me)).data;
ok(team.length === 1 && team[0].tg_id === hw.user.tg_id, "the team page shows whom the tester invited, not the other testers", team);
ok(hw.supplier === null && hw.staffOf?.id === "test-tort-studio" && (await call("GET", "/provider/sales", null, helper)).data.error === "owner_only", "an invited person works there as staff, without the money page", hw);

// 2. Made-up customers
const once = async () => (await call("POST", "/provider/play", null, me)).data.did;
const play = async () => { const did = await once(); return did === "ordering" ? once() : did; }; // like the app: an order that was placed is paid by the next call
ok((await once()) === "ordering" && !(await home()).open.some((l) => l.supplier_status === "new"), "a made-up customer places an order; unpaid, the bakery doesn't see it");
ok((await play()) === "ordered" && (await home()).open.some((l) => l.supplier_status === "new"), "once it is paid, the bakery has a new order");
const fresh = (await home()).open.find((l) => l.supplier_status === "new");
await call("PATCH", `/provider/orders/${fresh.id}`, { status: "accepted" }, me);
const f = (await call("GET", `/provider/fridges/${fresh.point_id}`, null, me)).data;
ok(/^\d{6}$/.test(f.testCode) && f.counted.length === 0, "the test site gives the fridge's code (there is no sticker to scan)");
const open = (body, point = fresh.point_id, code = f.testCode) => call("POST", `/provider/fridges/${point}/open`, { code, ...body }, me);
const door = (await open({ orderId: fresh.id, productId: fresh.product_id, variant: fresh.variant })).data;
await call("POST", `/provider/items/${door.id}/closed`, null, me);
ok(!(await home()).open.some((l) => l.id === fresh.id), "the tester brings the cake");
sql(`UPDATE door_items SET loaded_at = datetime('now', '-2 minutes') WHERE id = ${door.id}; DELETE FROM rate_limits WHERE key LIKE 'play:%'`);
const did = []; for (let i = 0; i < 6 && !did.includes("collected"); i++) did.push(await play());
const done = (await home()).done.find((l) => l.id === fresh.id);
ok(did.includes("collected") && done.order_status === "picked_up" && done.rating >= 4, "the customer collects it and rates it", [did, done]);
sql(`UPDATE door_items SET loaded_at = datetime('now', '-2 minutes') WHERE status = 'for_sale'; DELETE FROM rate_limits WHERE key = 'play:sale'`);
const left = (await home()).items.filter((i) => i.status === "for_sale").length;
for (let i = 0; i < 6 && !did.includes("sold"); i++) did.push(await play());
ok(did.includes("sold") && (await home()).items.filter((i) => i.status === "for_sale").length === left - 1, "somebody buys an item from a door", did);
await call("PATCH", "/provider/settings", { closed: true }, me);
sql(`UPDATE order_items SET supplier_status = 'accepted' WHERE supplier_status = 'new'; DELETE FROM rate_limits WHERE key LIKE 'play:%'`);
ok((await play()) !== "ordered", "a closed bakery gets no orders");
await call("PATCH", "/provider/settings", { closed: false }, me);

// 3. A new cake is approved by itself
const ref = await uploadPhoto(me);
const cake = (await call("POST", "/provider/products", { category: "cakes", price: 90000, name: { uz: "Sinov torti" }, description: { uz: "Sinov uchun qo'shilgan tort." }, weight: "1 kg", preorder: true, photos: [ref], daily_limit: 4,
  composition: { ingredients: { uz: "Un, tuxum, shakar" }, allergens: ["gluten"], weightG: 1000, portions: 8 } }, me)).data;
sql(`UPDATE products SET submitted_at = datetime('now', '-30 seconds') WHERE id = '${cake.id}'`);
ok((await play()) === "approved" && (await call("GET", `/catalog?fresh=${Date.now()}`)).data.products.some((p) => p.id === cake.id), "a new cake is approved after a moment, and customers see it");

// 4. Both apps together
const cust = (await call("POST", "/auth/guest")).data.token;
const mine = async (id) => (await call("GET", "/orders", null, cust)).data.find((o) => o.id === id);
const buy = async (items) => { const r = (await call("POST", "/orders", { pointId: "tsh-sergeli", payMethod: "click", items }, cust)).data; await call("POST", `/orders/${r.id}/demo-pay`, null, cust); sql(`UPDATE orders SET paid_at = datetime('now', '-50 seconds') WHERE id = '${r.id}'`); return r.id; };
const mix = await buy([{ productId: "chocolate-cake", variant: "whole", qty: 1 }, { productId: "strawberry-cake", variant: "whole", qty: 1 }, { productId: "blueberry-muffin", variant: "whole", qty: 2 }]);
await mine(mix);
const m1 = await mine(mix);
ok(m1.doors.length === 4 - 1 && m1.status === "preparing" && !!m1.pickup_code, "the other bakery's cakes arrive by themselves; this bakery's cake waits for the tester", [m1.status, m1.doors]);
ok((await home()).open.some((l) => l.id === mix && l.product_id === "chocolate-cake"), "the tester sees the customer app's order in the bakery app");
const sf = (await call("GET", "/provider/fridges/tsh-sergeli", null, me)).data;
const d2 = (await open({ orderId: mix, productId: "chocolate-cake", variant: "whole" }, "tsh-sergeli", sf.testCode)).data;
await call("POST", `/provider/items/${d2.id}/closed`, null, me);
const m2 = await mine(mix);
ok(m2.status === "ready" && m2.doors.length === 4, "after loading it, the customer's order is ready", [m2.status, m2.doors]);
await call("POST", `/orders/${mix}/demo-door`, { action: "open" }, cust);
await call("POST", `/orders/${mix}/demo-door`, { action: "close" }, cust);
ok((await mine(mix)).status === "picked_up", "and all its doors open with one code");
sql(`UPDATE settings SET value = datetime('now', '-20 minutes') WHERE key = 'test_bakery_seen'`);
const alone = await buy([{ productId: "chocolate-cake", variant: "whole", qty: 1 }]);
ok((await mine(alone)).status === "ready", "when nobody runs the bakery app, orders are baked by themselves again");
ok((await call("POST", "/provider/test-bakery", { leave: true }, me)).status === 200 && (await call("GET", "/provider/home", null, me)).status === 403, "a tester can leave the sample bakery");

console.log(failed ? `\n${failed} FAILED` : "\nTest bakery: all good");
process.exit(failed ? 1 : 0);
