// Customer app: design settings, sign-in through the bot, pickup day, ratings, and the test-build helpers.
import { execFileSync } from "node:child_process";

const API = process.env.API ?? "http://127.0.0.1:8787";
const SECRET = "local-webhook-secret";
let failed = 0;
const ok = (cond, msg, extra = "") => { console.log(`${cond ? "✓" : "✗"} ${msg}${cond ? "" : "  " + extra}`); if (!cond) failed++; };
async function call(method, path, body, token) {
  const res = await fetch(API + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch {}
  return { status: res.status, data };
}
const hook = (u) => fetch(API + "/tg/webhook", { method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": SECRET }, body: JSON.stringify(u) });
const sql = (q) => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "cakeout", "--local", "--json", "--command", q], { stdio: ["ignore", "pipe", "ignore"] }).toString())[0].results;
const dev = async (id, first_name) => (await call("POST", "/auth/dev", { id, first_name })).data.token;
const admin = await dev(1001, "Admin");
const cust = await dev(8701, "Nodira");

// 1. Design settings
const L = (s) => ({ uz: s, ru: s, en: s });
const empty = (await call("GET", "/app/config")).data;
ok(JSON.stringify(empty.config) === "{}", "the app starts with its built-in design");
ok((await call("PUT", "/admin/app-config", { theme: { brand: "#123456" } }, cust)).status === 403, "customers can't change the design");
ok((await call("PUT", "/admin/app-config", { theme: { brand: "#ffe0e8" } }, admin)).data.error === "colour_too_light", "a colour that would make white text unreadable is refused");
ok((await call("PUT", "/admin/app-config", { theme: { brand: "red;}" } }, admin)).data.error === "bad_colour", "only real colours");
ok((await call("PUT", "/admin/app-config", { notice: { on: true, text: L("") } }, admin)).data.error === "notice_text_required", "a notice needs text");
ok((await call("PUT", "/admin/app-config", { home: [{ id: "cakes", on: true }, { id: "cakes", on: true }] }, admin)).data.error === "bad_home", "a section can't be listed twice");
const first = { theme: { brand: "#1E5E38", radius: 8, font: "inter" }, home: [{ id: "cakes", on: true }, { id: "fridge", on: false }], features: { rating: false }, notice: { on: true, text: L("Bayram!") }, texts: { cart: L("Savatcha") }, junk: 1 };
const saved = (await call("PUT", "/admin/app-config", first, admin)).data;
ok(saved.config.theme.brand === "#1e5e38" && saved.config.texts.cart.uz === "Savatcha" && !("junk" in saved.config), "a change is saved, unknown fields dropped");
ok((await call("GET", "/app/config")).data.config.home[0].id === "cakes", "the app sees it straight away");
ok((await call("POST", "/admin/app-config/undo", null, admin)).data.config.theme === undefined, "undo brings the previous design back");
ok((await call("POST", "/admin/app-config/undo", null, admin)).data.config.theme.radius === 8, "undo again returns to the change");
await call("PUT", "/admin/app-config", {}, admin);

// 2. Sign-in from the Android app through the bot
const from = { id: 8702, first_name: "Sardor", language_code: "ru" };
const login = async () => { const s = (await call("POST", "/auth/app/start")).data; return { ...s, code: s.url.split("login_")[1] }; };
const poll = (p) => call("POST", "/auth/app/poll", { poll: p });
const tap = (code, n, f = from) => hook({ callback_query: { id: "1", from: f, data: `lg:${code}:${n}`, message: { chat: { id: f.id }, message_id: 5 } } });
const a = await login();
ok(a.number >= 10 && a.number <= 99 && a.code?.length === 24 && !a.url.includes(a.poll), "the app gets a bot link, a number and its own secret");
ok((await poll(a.poll)).data.state === "pending", "nobody is signed in before the bot confirms");
ok((await hook({ message: { chat: { id: 8702, type: "private" }, from, text: `/start login_${a.code}` } })).ok && (await poll(a.poll)).data.state === "pending", "opening the link alone doesn't sign in");
await tap(a.code, a.number);
const s1 = (await poll(a.poll)).data;
ok(s1.state === "ok" && s1.user.tg_id === 8702, "tapping the right number signs the person in");
ok((await call("GET", "/me", null, s1.token)).data.user.first_name === "Sardor", "the session works");
ok((await poll(a.poll)).data.state === "expired", "a sign-in is handed out once");
const b = await login();
await tap(b.code, b.number === 99 ? 98 : b.number + 1);
ok((await poll(b.poll)).data.state === "refused", "a wrong number refuses the sign-in");
await tap(b.code, b.number);
ok((await poll(b.poll)).data.state === "refused", "…and there is no second try");
const x = await login();
sql(`UPDATE app_logins SET expires_at = datetime('now', '-1 minute')`);
await tap(x.code, x.number);
ok((await poll(x.poll)).data.state === "expired", "an old link no longer works");
ok((await poll("zz")).status === 400, "junk secrets are refused");
ok(sql(`SELECT code_hash FROM app_logins`).every((r) => r.code_hash.length === 64 && r.code_hash !== x.code), "codes are stored hashed");

// 3. Pickup day
const tashkent = (n) => new Date(Date.now() + 5 * 3600_000 + n * 86400_000).toISOString().slice(0, 10);
const order = (items, pickupDate) => call("POST", "/orders", { pointId: "tsh-chilonzor", payMethod: "click", items, ...(pickupDate ? { pickupDate } : {}) }, cust);
const whole = [{ productId: "medovik", variant: "whole", qty: 1 }], slice = [{ productId: "medovik", variant: "portion", qty: 1 }];
const today = await order(whole, tashkent(0));
ok(today.data.error === "bad_pickup_day" && today.data.earliest > tashkent(0), "a cake can't be baked for today");
ok((await order(whole, tashkent(40))).data.error === "bad_pickup_day", "…nor for a day too far away");
ok((await order(whole, "2027-02-31")).data.error === "bad_pickup_day", "…nor for a day that doesn't exist");
ok((await order(slice, tashkent(3))).data.error === "pickup_day_not_needed", "slices already in the fridge need no day");
const day = tashkent(7), big = await order(whole, day);
ok(big.status === 201, "a cake can be ordered for next week", JSON.stringify(big.data));
await call("POST", `/orders/${big.data.id}/demo-pay`, null, cust);
const mine = async (id) => (await call("GET", "/orders", null, cust)).data.find((o) => o.id === id);
const bo = await mine(big.data.id);
ok(bo.pickup_date === day, "the order keeps its day");
ok(bo.pickup_expires_at.slice(0, 10) > day, "its pickup code is still valid after that day", bo.pickup_expires_at);
const plain = await order(whole);
ok(plain.status === 201 && (await mine(plain.data.id)).pickup_date === null, "orders without a day work as before");

// 4. Collect and rate
const sl = await order(slice);
ok((await call("POST", `/orders/${sl.data.id}/rating`, { rating: 5 }, cust)).data.error === "not_collected", "only collected orders can be rated");
await call("POST", `/orders/${sl.data.id}/demo-pay`, null, cust);
const other = await dev(8703, "Boshqa");
ok((await call("POST", `/orders/${sl.data.id}/demo-door`, { action: "open" }, other)).status === 404, "nobody can open another person's order");
ok((await call("POST", `/orders/${sl.data.id}/demo-door`, { action: "close" }, cust)).data.error === "door_not_open", "the test door can't close before it opens");
ok(!!(await call("POST", `/orders/${sl.data.id}/demo-door`, { action: "open" }, cust)).data.cell, "the test door opens a compartment");
ok((await mine(sl.data.id)).pickup_state === "used" && (await mine(sl.data.id)).status !== "picked_up", "…and the order is not collected until the door closes");
await call("POST", `/orders/${sl.data.id}/demo-door`, { action: "close" }, cust);
ok((await mine(sl.data.id)).status === "picked_up", "closing the door collects it");
ok((await call("POST", `/orders/${sl.data.id}/rating`, { rating: 6 }, cust)).data.error === "bad_rating", "ratings are 1–5");
ok((await call("POST", `/orders/${sl.data.id}/rating`, { rating: 5 }, other)).status === 404, "only the buyer rates");
ok((await call("POST", `/orders/${sl.data.id}/rating`, { rating: 2 }, cust)).status === 200 && (await call("POST", `/orders/${sl.data.id}/rating`, { rating: 4 }, cust)).status === 200, "a rating can be given and changed");
const p = (await call("GET", "/catalog")).data.products.find((i) => i.id === "medovik");
ok(p.rating === 4 && p.ratings === 1, "the catalog shows the new average once per customer", JSON.stringify([p.rating, p.ratings]));
ok((await mine(sl.data.id)).rating === 4, "the order remembers its rating");

// 5. Test guests
const g = await call("POST", "/auth/guest");
ok(g.status === 200 && g.data.user.role === "customer" && (await call("GET", "/app/config")).data.testLogin === true, "test builds can sign in as a made-up customer");

console.log(failed ? `\n${failed} FAILED` : "\nCustomer app: all good");
process.exit(failed ? 1 : 0);
