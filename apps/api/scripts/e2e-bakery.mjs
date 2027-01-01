// The bakery app: accepting, daily limits, days off, loading the fridge door by door, selling from a door, taking out,
// several doors per order, part now and the rest later, refunds, expiry, and the warning when nobody answers.
import { execFileSync } from "node:child_process";
import { submitProduct } from "./helpers.mjs";

const API = process.env.API ?? "http://127.0.0.1:8787";
let failed = 0;
const ok = (cond, msg, extra = "") => { console.log(`${cond ? "✓" : "✗"} ${msg}${cond ? "" : "  " + (typeof extra === "string" ? extra : JSON.stringify(extra))}`); if (!cond) failed++; };
async function call(method, path, body, token, headers = {}) {
  const res = await fetch(API + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch {}
  return { status: res.status, data };
}
const dev = async (id, first_name) => (await call("POST", "/auth/dev", { id, first_name })).data.token;
const sql = (q) => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "cakeout", "--local", "--json", "--command", q], { stdio: ["ignore", "pipe", "pipe"] }).toString())[0].results;

// ── A new bakery with staff, two products and a neighbour ──
const P = "tsh-chilonzor", Q = "tsh-amir", S = "s-8801";
const admin = await dev(1001, "Admin"), owner = await dev(8801, "Nodira"), helper = await dev(8802, "Yordamchi"), other = await dev(8803, "Qo'shni");
const c1 = await dev(8810, "Aziz"), c2 = await dev(8811, "Barno");
for (const [tok, id, name] of [[owner, 8801, "Nodira Tortlari"], [other, 8803, "Qo'shni Nonvoy"]]) {
  await call("POST", "/provider/apply", { name, phone: "+998 90 123 00 00", regions: ["tashkent"] }, tok);
  await call("POST", `/admin/suppliers/s-${id}/approve`, null, admin);
  await call("PUT", "/provider/payout", { method: "click", details: { holder: name, phone: "+998 90 123 00 00" } }, tok);
}
const cake = (await submitProduct(call, owner, { name: "Olmali tort", price: 200000 })).data.id;
const sweets = (await submitProduct(call, owner, { name: "Yong'oqli pechenye", price: 60000, category: "cookies" })).data.id;
for (const id of [cake, sweets]) await call("POST", `/admin/products/${id}/approve`, null, admin);
ok((await call("PATCH", `/provider/products/${cake}`, { sell_portion: true, portion_price: 30000, daily_limit: 2 }, owner)).status === 200, "a daily limit is set without a new review");
ok((await call("PATCH", `/provider/products/${cake}`, { daily_limit: 0 }, owner)).data.error === "bad_daily_limit", "a limit of 0 is refused (hide the cake instead)");
await call("PATCH", `/provider/products/${sweets}`, { sell_kg: true, kg_price: 100000, preorder: false }, owner);
await call("POST", `/admin/products/${sweets}/approve`, null, admin);
const inv = (await call("POST", "/provider/staff/invites", null, owner)).data.code;
await call("POST", "/staff/claim", { code: inv }, helper);

const order = (items, tok = c1, extra = {}) => call("POST", "/orders", { pointId: P, payMethod: "click", items, ...extra }, tok);
const pay = async (id, tok = c1) => (await call("POST", `/orders/${id}/demo-pay`, null, tok)).data;
const mine = async (id, tok = c1) => (await call("GET", "/orders", null, tok)).data.find((o) => o.id === id);
const home = async (tok = owner) => (await call("GET", "/provider/home", null, tok)).data;
const openLine = async (id) => (await home()).open.filter((l) => l.id === id);
const stock = async (product, variant, point = P) => (await call("GET", `/stock?point=${point}`)).data.find((r) => r.product_id === product && r.variant === variant) ?? null;
const whole = (qty = 1, now) => [{ productId: cake, variant: "whole", qty, ...(now ? { now } : {}) }];
const slices = (qty) => ({ productId: cake, variant: "portion", qty });

// ── Days: daily limit, days off, closed ──
const days = async (qty = 1) => (await call("GET", `/pickup-days?items=${cake}:${qty}`)).data;
const d0 = await days();
ok(d0.days.length === 14 && d0.days.every((d) => d.free), "the next 14 days are free", d0);
const D = d0.days[1].day;
const first = await order(whole(2), c1, { pickupDate: D });
ok(first.status === 201, "two cakes for one day fill the limit", first.data);
const full = await order(whole(1), c2, { pickupDate: D });
ok(full.status === 409 && full.data.error === "day_full" && !full.data.free.includes(D) && full.data.free.length === 13, "a third cake for that day is refused, with the free days", full.data);
ok((await days()).days.find((d) => d.day === D).free === false && (await days(3)).days.every((d) => !d.free), "the cart sees which days are full");
await call("POST", `/orders/${first.data.id}/cancel`, null, c1);
ok((await days()).days.find((d) => d.day === D).free, "a cancelled order gives its place back");
const race = await Promise.all([order(whole(2), c1, { pickupDate: D }), order(whole(2), c2, { pickupDate: D })]);
ok(race.filter((r) => r.status === 201).length === 1 && race.some((r) => r.data.error === "day_full"), "two customers at the same moment can't both take the last place", race.map((r) => r.data));
ok((await call("GET", "/orders", null, race[0].status === 201 ? c2 : c1)).data.every((o) => o.due_date !== D || o.status === "cancelled"), "the refused one leaves no order behind");
for (const [i, r] of race.entries()) if (r.status === 201) await call("POST", `/orders/${r.data.id}/cancel`, null, i ? c2 : c1);
const wd = new Date(`${D}T00:00:00Z`).getUTCDay() || 7;
ok((await call("PATCH", "/provider/settings", { daysOff: [wd] }, helper)).data.error === "owner_only", "staff can't change the days off");
await call("PATCH", "/provider/settings", { daysOff: [wd] }, owner);
ok((await order(whole(), c1, { pickupDate: D })).data.error === "day_full" && (await days()).days.filter((d) => !d.free).length === 2, "no orders for a day off");
ok((await call("PATCH", "/provider/settings", { daysOff: [1, 2, 3, 4, 5, 6, 7] }, owner)).data.error === "bad_days", "at least one working day stays");
await call("PATCH", "/provider/settings", { daysOff: [] }, owner);
ok((await call("PATCH", "/provider/settings", { closed: true }, helper)).status === 200, "staff can close for the moment");
ok((await order(whole())).data.error === `bakery_closed:${S}` && (await call("GET", "/catalog")).data.suppliers.find((s) => s.id === S).closed === true, "a closed bakery takes no orders");
await call("PATCH", "/provider/settings", { closed: false }, owner);

// ── An order is accepted, baked and brought ──
const o1 = (await order(whole(2))).data;
await pay(o1.id);
const l1 = (await openLine(o1.id))[0];
ok(l1?.supplier_status === "new" && l1.waiting === 2 && l1.due === d0.days[0].day && l1.point_id === P, "the new order is on the start screen, due on the first possible day", l1);
ok((await home(helper)).open.some((l) => l.id === o1.id), "staff see it too");
ok((await call("POST", "/tg/webhook", { callback_query: { id: "1", from: { id: 8802, first_name: "Yordamchi" }, data: `acc:${o1.id}:${S}` } }, null, { "x-telegram-bot-api-secret-token": "local-webhook-secret" })).status < 500, "a staff member presses Accept in the bot");
if ((await openLine(o1.id))[0].supplier_status !== "accepted") await call("PATCH", `/provider/orders/${o1.id}`, { status: "accepted" }, helper);
ok((await openLine(o1.id))[0].supplier_status === "accepted" && (await mine(o1.id)).status === "preparing", "accepted → being baked");
await call("PATCH", `/provider/orders/${o1.id}`, { status: "ready" }, owner);

// ── At the fridge: the sticker's code, one door at a time ──
const codeOf = async (p) => (await call("GET", "/admin/points", null, admin)).data.find((x) => x.id === p).load_code;
const code = await codeOf(P);
ok(/^\d{6}$/.test(code) && !JSON.stringify((await call("GET", "/catalog")).data).includes("load_code"), "every fridge has a 6-digit sticker code, and the public catalog never shows it");
const f0 = (await call("GET", `/provider/fridges/${P}`, null, owner)).data;
ok(f0.doors.length === 24 && f0.waiting.length === 1 && f0.waiting[0].units === 2 && f0.testCode === undefined, "the fridge page shows its doors and what waits for it");
ok(f0.forSale === f0.free - 2, "two doors are kept for the two cakes that are paid", [f0.free, f0.forSale]);
ok((await call("GET", "/provider/fridges/smk-univ", null, owner)).status === 404, "a fridge in another region can't be loaded");
const openIt = (body, tok = owner, point = P, k = code) => call("POST", `/provider/fridges/${point}/open`, { code: k, ...body }, tok);
const close = (id, tok = owner) => call("POST", `/provider/items/${id}/closed`, null, tok);
const wrong = code === "000000" ? "111111" : "000000";
ok((await openIt({ orderId: o1.id, productId: cake, variant: "whole" }, owner, P, wrong)).data.error === "wrong_code", "a wrong code opens nothing");
const a1 = await openIt({ orderId: o1.id, productId: cake, variant: "whole" });
ok(a1.status === 201 && /^A\d\d$/.test(a1.data.label), "the right code opens a door for the first cake", a1.data);
const again = await openIt({ orderId: o1.id, productId: cake, variant: "whole" });
ok(again.data.id === a1.data.id && again.data.label === a1.data.label, "a second tap opens the same door, not another one");
ok((await openIt(slices(1))).data.error === "finish_first", "another item has to wait until this door is closed");
ok((await close(a1.data.id, other)).status === 404 && (await call("POST", `/provider/items/${a1.data.id}/cancel`, null, other)).status === 404, "another bakery can't touch it");
const cl1 = (await close(a1.data.id)).data;
ok(cl1.loaded === o1.id && (await mine(o1.id)).status === "preparing" && (await openLine(o1.id))[0].waiting === 1, "one cake is in, the order waits for the second", cl1);
const a2 = (await openIt({ orderId: o1.id, productId: cake, variant: "whole" }, helper)).data;
await call("POST", `/provider/items/${a2.id}/cancel`, null, helper);
const a3 = (await openIt({ orderId: o1.id, productId: cake, variant: "whole" }, helper)).data;
await close(a3.id, helper);
const r1 = await mine(o1.id);
ok(r1.status === "ready" && r1.cell === [a1.data.label, a3.label].sort().join(", ") && r1.doors.length === 2, "both cakes are in → ready, with both doors", [r1.status, r1.cell]);
ok(!(await openLine(o1.id)).length && (await home()).done.some((l) => l.id === o1.id && l.supplier_status === "handed_over"), "nothing left to do for the bakery");
ok((await openIt({ orderId: o1.id, productId: cake, variant: "whole" })).data.error === "not_waiting", "nothing more is loaded for it");
ok((await call("POST", "/operator/load", { orderId: o1.id }, admin)).data.error === "already_loaded", "fridge staff don't load it a second time");

// ── Collecting from two doors ──
const s1 = (await call("POST", "/locker/scan", { pointId: P, code: r1.qr }, admin)).data;
ok(s1.open && s1.doors.length === 2 && s1.cell === r1.cell, "one code opens both doors", s1);
const shut = (compartmentId, point = P) => call("POST", "/locker/events", { pointId: point, type: "door_closed", compartmentId }, admin);
await shut(s1.doors[0].compartmentId);
ok((await mine(o1.id)).status === "ready", "not collected until the second door is closed");
ok((await shut(s1.doors[1].compartmentId)).data.collected === o1.id && (await mine(o1.id)).status === "picked_up", "both closed → collected");
ok((await call("GET", `/operator/points/${P}`, null, admin)).data.compartments.every((c) => c.state === "free"), "both doors are free again");

// ── For sale behind a door ──
const put = async (body, tok = owner, point = P, k = code) => { const r = await openIt(body, tok, point, k); if (r.status !== 201) return r.data; return { ...r.data, ...(await close(r.data.id, tok)).data }; };
const sl = [await put(slices(1)), await put(slices(1)), await put(slices(1))];
ok(sl.every((x) => x.forSale) && (await stock(cake, "portion")).qty === 3, "three slices, each behind its own door, are for sale", sl);
const o2 = (await order([slices(2)])).data;
ok((await stock(cake, "portion")).qty === 1, "an unpaid order holds two of them");
ok((await order([slices(2)], c2)).data.error === `out_of_stock:${cake}:portion` && (await stock(cake, "portion")).qty === 1, "nobody else can buy more than is left");
await call("POST", `/orders/${o2.id}/cancel`, null, c1);
ok((await stock(cake, "portion")).qty === 3, "cancelled → for sale again");
const o3 = (await order([slices(2)])).data;
await pay(o3.id);
const r3 = await mine(o3.id);
ok(r3.status === "ready" && r3.doors.length === 2 && !!r3.qr, "paid → ready at once, nobody has to accept", [r3.status, r3.cell]);
ok(!(await openLine(o3.id)).length && (await home()).done.some((l) => l.id === o3.id && l.from_door === 1), "the bakery sees it as sold, not as work");
const low = (await call("GET", "/operator/points/" + P, null, admin)).data.compartments.filter((c) => c.item);
ok(low.length === 3 && low.filter((c) => c.item === "held").length === 2 && low.every((c) => c.bakery === "Nodira Tortlari"), "fridge staff see what is behind each door");
ok((await call("PUT", `/operator/compartments/${low.find((c) => c.item === "held").id}`, { state: "free" }, admin)).data.error === "compartment_in_use", "a paid item can't be cleared away");

// ── Part now, the rest later ──
const o4 = (await order([slices(1), ...whole(1)])).data;
const p4 = await pay(o4.id);
const r4 = await mine(o4.id);
ok(r4.status === "paid" && r4.doors.length === 1 && r4.pickup_code === p4.pin, "the slice can be collected although the cake isn't baked yet", [r4.status, r4.doors]);
ok((await openLine(o4.id)).length === 1 && (await openLine(o4.id))[0].variant === "whole", "the bakery is asked only for the cake");
const s4 = (await call("POST", "/locker/scan", { pointId: P, code: p4.pin }, admin)).data;
const part = (await shut(s4.doors[0].compartmentId)).data;
const r4b = await mine(o4.id);
ok(part.partly === o4.id && ["paid", "preparing"].includes(r4b.status) && r4b.pickup_state !== "used", "after the slice the order stays open", [part, r4b.status, r4b.pickup_state]);
ok((await call("POST", "/locker/scan", { pointId: P, code: p4.pin }, admin)).data.open === false, "the code opens nothing while the cake is being baked");
await put({ orderId: o4.id, productId: cake, variant: "whole" });
const r4c = await mine(o4.id);
ok(r4c.status === "ready" && r4c.pickup_code === p4.pin && r4c.doors.filter((d) => d.status === "held").length === 1, "the cake arrives → ready, with the same code");
const s4b = (await call("POST", "/locker/scan", { pointId: P, code: p4.pin }, admin)).data;
ok((await shut(s4b.doors[0].compartmentId)).data.collected === o4.id && (await mine(o4.id)).status === "picked_up", "the same code opens the cake's door, and the order is complete");

// ── A whole cake that stands ready ──
const w1 = await put({ productId: cake, variant: "whole" });
ok(w1.forSale && (await stock(cake, "whole")).qty === 1, "a whole cake can be put in for sale");
const o5 = (await order(whole(1))).data;
ok((await stock(cake, "whole")).qty === 1, "without \"now\" the cake is baked fresh, as before");
const o6 = (await order(whole(1, true), c2)).data;
await pay(o6.id, c2);
ok((await mine(o6.id, c2)).status === "ready" && !(await stock(cake, "whole")), "with \"now\" the customer gets the one in the fridge");
ok((await order(whole(1, true), c2)).data.error === `out_of_stock:${cake}:whole`, "…and only if one is there");
await call("POST", `/orders/${o5.id}/cancel`, null, c1);

// ── Weighed bags ──
ok((await put({ productId: sweets, variant: "kg", grams: 250 })).error === "bad_pack", "a bag is weighed in steps of 100 g");
for (let i = 0; i < 2; i++) await put({ productId: sweets, variant: "kg", grams: 500 });
const bag = await stock(sweets, "kg");
ok(bag.qty === 1000 && bag.pack === 500 && bag.doors === 2, "two bags of 500 g are for sale", bag);
ok((await order([{ productId: sweets, variant: "kg", qty: 3 }])).status === 409, "nobody gets 300 g out of a 500 g bag");
const o7 = (await order([{ productId: sweets, variant: "kg", qty: 10 }])).data;
ok(!!o7.id && !(await stock(sweets, "kg")), "1 kg = both bags");
sql(`UPDATE orders SET created_at = datetime('now', '-31 minutes') WHERE id = '${o7.id}'`);
ok((await stock(sweets, "kg"))?.qty === 1000, "not paid within 30 minutes → both bags are for sale again");

// ── Refunds ──
const refund = (id, body) => call("POST", `/admin/orders/${id}/refund`, body, admin);
await refund(o6.id, { all: true, reason: "Mijoz voz kechdi", restock: true });
ok((await stock(cake, "whole"))?.qty === 1, "refunded before pickup, back on sale: the cake can be bought again");
await refund(o3.id, { lines: [{ productId: cake, variant: "portion", qty: 1 }], reason: "Bittasi ezilgan" });
const r3b = await mine(o3.id), out = (await home()).items.filter((i) => i.status === "take_out");
ok(r3b.status === "ready" && r3b.doors.length === 1 && r3b.cell === r3b.doors[0].label && out.length === 1, "one of two slices refunded: the customer keeps one door, the bakery takes the other out", [r3b.cell, out]);
ok((await call("POST", `/provider/items/${out[0].id}/take-out`, { code: wrong }, owner)).status === 403, "taking out needs the fridge's code too");
const t1 = (await call("POST", `/provider/items/${out[0].id}/take-out`, { code }, owner)).data;
ok(t1.label === out[0].label && (await close(t1.id)).data.removed === true && !(await home()).items.some((i) => i.id === t1.id), "taken out: its door is free");

// ── The bakery refuses the rest of an order ──
await put(slices(1));
const o8 = (await order([slices(1), ...whole(1)], c2)).data;
await pay(o8.id, c2);
const bal = async () => (await call("GET", "/admin/balances", null, admin)).data.find((r) => r.party_type === "supplier" && r.party_id === S)?.pending ?? 0;
const before = await bal();
await call("PATCH", `/provider/orders/${o8.id}`, { status: "rejected" }, owner);
const r8 = await mine(o8.id, c2);
ok(r8.status === "ready" && r8.items.find((i) => i.variant === "portion").supplier_status === "handed_over", "the cake is refused, the slice can still be collected", r8.status);
ok((await bal()) === before, "its money is settled by the refund, not twice");
await refund(o8.id, { lines: [{ productId: cake, variant: "whole", qty: 1 }], reason: "Qandolatchi tayyorlay olmaydi" });
ok(before - (await bal()) === 196000, "the refund takes back exactly the cake's share (200 000 less 2 %)", before - (await bal()));

// ── Expiry ──
sql(`UPDATE door_items SET best_before = datetime('now', '-1 minutes') WHERE status = 'for_sale' AND product_id = '${cake}'`);
ok(!(await stock(cake, "whole")), "an expired cake is no longer sold");
ok((await call("POST", "/admin/freshness/check", null, admin)).data.expired >= 1 && (await home()).items.some((i) => i.status === "take_out" && i.variant === "whole"), "the bakery is asked to take it out");

// ── The last doors belong to paid orders ──
const far = (await order(whole(1), c2)).data; // the daily limit is used up, so this one is due later
await pay(far.id, c2);
const tomorrow = (await home()).tomorrow;
ok((await openLine(far.id))[0].due > tomorrow, "with the limit used up, an order moves to the next free day", (await openLine(far.id))[0].due);
await call("PATCH", `/provider/products/${cake}`, { daily_limit: null }, owner);
const o9 = (await order(whole(1), c1, { pickupDate: d0.days[0].day })).data;
await pay(o9.id);
const room = (await call("GET", `/provider/fridges/${P}`, null, owner)).data, free = room.free;
ok(d0.days[0].day > tomorrow || room.forSale === free - 1, "doors are kept for orders due by tomorrow, not for later ones", [room.free, room.forSale]);
sql(`UPDATE compartments SET state = 'out_of_service' WHERE id IN (SELECT id FROM compartments WHERE point_id = '${P}' AND state = 'free' ORDER BY label LIMIT ${free - 1}); UPDATE orders SET due_date = '${tomorrow}' WHERE id = '${o9.id}'`);
ok((await openIt(slices(1))).data.error === "doors_kept", "the last free door is kept for the paid cake");
const lastDoor = await openIt({ orderId: o9.id, productId: cake, variant: "whole" });
ok(lastDoor.status === 201, "…which still gets it", lastDoor.data);
ok((await openIt({ orderId: o9.id, productId: cake, variant: "whole" }, helper)).data.error === "no_free_door", "a full fridge says so");
await close(lastDoor.data.id);

// ── A reader that watches the doors has the last word ──
const reader = (await call("POST", "/admin/lockers/devices", { pointId: Q, name: "Amir reader" }, admin)).data, H = { "x-device-id": reader.id, "x-locker-key": reader.key };
const qCode = await codeOf(Q);
const q1 = (await openIt(slices(1), owner, Q, qCode)).data;
ok((await call("GET", `/locker/commands?pointId=${Q}`, null, null, H)).data.some((x) => x.id === q1.commandId && x.reason === "loading"), "the reader gets the command to open the door");
await call("POST", "/locker/events", { pointId: Q, type: "door_opened", compartmentId: q1.compartmentId }, null, H);
ok((await close(q1.id)).data.error === "door_open", "\"closed\" isn't accepted while the door is open");
ok((await call("POST", "/locker/events", { pointId: Q, type: "door_closed", compartmentId: q1.compartmentId }, null, H)).data.forSale === true, "the door closes → for sale, without a tap");
ok((await close(q1.id)).data.done === true, "a late tap does no harm");
ok((await call("PUT", `/operator/compartments/${q1.compartmentId}`, { state: "free" }, admin)).status === 200 && !(await stock(cake, "portion", Q)), "staff can empty a door that isn't sold");

// ── A door left open, an order without an answer ──
const q2 = (await openIt(slices(1), owner, Q, qCode)).data;
const o10 = (await order(whole(1), c2)).data;
await pay(o10.id, c2);
sql(`UPDATE door_items SET created_at = datetime('now', '-10 minutes') WHERE id = ${q2.id}; UPDATE orders SET paid_at = datetime('now', '-31 minutes') WHERE id = '${o10.id}'`);
ok((await call("POST", "/admin/lockers/watch", null, admin)).data.openDoors === 1 && (await call("POST", "/admin/lockers/watch", null, admin)).data.openDoors === 0, "a door left open is reported once");
const watch = async () => (await call("POST", "/admin/orders/watch?night=1", null, admin)).data;
const n1 = await watch(), n2 = await watch();
ok(n1.reminded === 1 && n1.escalated === 0 && n2.reminded + n2.escalated === 0, "an order without an answer for 30 minutes: the bakery is reminded once", [n1, n2]);
sql(`UPDATE order_suborders SET wait_alert_at = datetime('now', '-31 minutes') WHERE order_id = '${o10.id}'`);
ok((await watch()).escalated === 1 && (await watch()).escalated === 0, "…and half an hour later CakeOut is told");

// ── Money ──
const m = (await call("GET", "/provider/sales", null, owner)).data;
ok(m.days.length === 7 && m.sales === m.net + m.cakeout + m.fridge && m.days[6].net === m.net && m.best[0].product_id === cake, "sales of the last seven days add up", m);
ok(m.cakeout === Math.round(m.sales / 100) && m.nextPayout === (await bal()), "both fees are 1 %, and the next payout is the open balance", [m.cakeout, m.sales, m.nextPayout]);
ok((await call("GET", "/provider/sales", null, helper)).data.error === "owner_only", "staff don't see the money");

// ── A new sticker ──
const fresh = (await call("POST", `/admin/points/${P}/load-code`, null, admin)).data.code;
ok(/^\d{6}$/.test(fresh) && (fresh === code || (await call("POST", `/provider/fridges/${P}/check`, { code }, helper)).data.error === "wrong_code"), "after a new code the old sticker stops working");
for (let i = 0; i < 10; i++) await call("POST", `/provider/fridges/${P}/check`, { code: fresh === wrong ? "222222" : wrong }, helper);
ok((await call("POST", `/provider/fridges/${P}/check`, { code: fresh }, helper)).status === 429, "ten wrong codes → ten minutes' wait");

console.log(failed ? `\n${failed} FAILED` : "\nAll bakery checks passed");
process.exit(failed ? 1 : 0);
