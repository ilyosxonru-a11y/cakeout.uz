// Portions / kg / whole, refrigerator stock, demo payment, pickup QR and the fridge door.
// Run against a fresh local DB: node scripts/e2e-sales.mjs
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
const P = "tsh-chilonzor";
const stockOf = async (pid, v, point = P) => ((await call("GET", `/stock?point=${point}`)).data.find((r) => r.product_id === pid && r.variant === v)?.qty ?? 0);

const cust = await login(7301, "Kamola");
const other = await login(7302, "Bobur");
const admin = (await call("POST", "/auth/dev", { id: 1001, first_name: "Admin" })).data?.token;

// 1. Catalog exposes sale options, stock is public
const cat = (await call("GET", "/catalog")).data;
const nap = cat.products.find((p) => p.id === "napoleon");
const choco = cat.products.find((p) => p.id === "choco-cookie");
ok(nap.sell_portion === 1 && nap.portion_price === 18000 && nap.composition.portions === 12, "catalog: Napoleon sold by portion at 18 000 (12 portions)");
ok(choco.sell_kg === 1 && choco.kg_price === 125000, "catalog: chocolate cookies sold by kg at 125 000/kg");
const N0 = await stockOf("napoleon", "portion"), C0 = await stockOf("choco-cookie", "kg"), T0 = await stockOf("tiramisu", "whole");
ok(N0 >= 6 && C0 >= 1000 && T0 >= 1, `stock is public: ${N0} Napoleon portions, ${C0} g cookies, ${T0} tiramisu at Chilonzor`);

// 2. Order portions + kg + whole; prices, weights and stock from the server
const ord = await call("POST", "/orders", { pointId: P, payMethod: "click", items: [
  { productId: "napoleon", variant: "portion", qty: 2 },
  { productId: "choco-cookie", variant: "kg", qty: 5 }, // 5 × 100 g = 500 g
  { productId: "tiramisu", variant: "whole", qty: 1 },
] }, cust);
ok(ord.status === 201 && ord.data.total === 2 * 18000 + 5 * 12500 + 38000, "order total = 2 portions + 500 g + 1 whole = 136 500", JSON.stringify(ord.data));
ok(ord.data.demo === true && /\/pay\/\?order=[A-Z0-9]{8}&method=click$/.test(ord.data.payUrl), "demo mode: payUrl points to our pay page");
ok(await stockOf("napoleon", "portion") === N0 - 2 && await stockOf("choco-cookie", "kg") === C0 - 500 && await stockOf("tiramisu", "whole") === T0 - 1, "stock reserved: −2 portions, −500 g, −1 tiramisu");

ok((await call("POST", "/orders", { pointId: P, payMethod: "click", items: [{ productId: "napoleon", variant: "portion", qty: N0 - 1 }] }, cust)).status === 409, "can't take more portions than are in the fridge");
ok(await stockOf("napoleon", "portion") === N0 - 2, "a failed order doesn't touch stock");
ok((await call("POST", "/orders", { pointId: P, payMethod: "click", items: [{ productId: "tiramisu", variant: "portion", qty: 1 }] }, cust)).status === 400, "can't buy a variant the product isn't sold as");
const E0 = await stockOf("eclairs", "whole");
const short = await call("POST", "/orders", { pointId: P, payMethod: "click", items: [{ productId: "eclairs", variant: "whole", qty: 1 }, { productId: "cheesecake", variant: "whole", qty: 9 }] }, cust);
ok(short.status === 409 && await stockOf("eclairs", "whole") === E0, "multi-line order short on one line rolls back the others");

// 3. QR hidden before payment; can't pay someone else's order
let mine = (await call("GET", "/orders", null, cust)).data.find((o) => o.id === ord.data.id);
ok(mine.qr === null && mine.pickup_code === null, "no QR before payment");
ok(mine.items.find((i) => i.variant === "portion")?.unit_weight_g === 100 && mine.items.find((i) => i.variant === "kg")?.unit_weight_g === 100, "order lines keep variant and weight (portion 100 g, kg in 100 g steps)");
ok((await call("POST", `/orders/${ord.data.id}/demo-pay`, null, other)).status === 404, "another customer can't pay this order");

// 4. Demo pay → paid + QR
const paid = await call("POST", `/orders/${ord.data.id}/demo-pay`, null, cust);
ok(paid.status === 200 && /^CO2\.[A-Z0-9]{8}\.[0-9a-f]{32}$/.test(paid.data.qr) && /^\d{6}$/.test(paid.data.pin), "demo pay approves the order and returns a QR token + 6-digit PIN", JSON.stringify(paid.data));
ok((await call("POST", `/orders/${ord.data.id}/demo-pay`, null, cust)).status === 409, "can't pay twice");
mine = (await call("GET", "/orders", null, cust)).data.find((o) => o.id === ord.data.id);
ok(mine.status === "paid" && mine.demo_paid === 1 && mine.qr === paid.data.qr, "My orders shows paid + same QR");

// 5. Fridge door
const qr = paid.data.qr;
const scan = (body, tok, hdr) => call("POST", "/locker/scan", body, tok, hdr);
ok((await scan({ pointId: P, code: qr })).status === 401, "scanner without key/admin is refused");
ok((await scan({ pointId: P, code: qr }, cust)).status === 401, "a customer session can't open doors");
if (admin) {
  const forged = qr.slice(0, -1) + (qr.endsWith("0") ? "1" : "0");
  ok((await scan({ pointId: P, code: forged }, admin)).data.reason === "invalid_qr", "forged QR keeps the door shut");
  ok((await scan({ pointId: "tsh-yunusobod", code: qr }, admin)).data.reason === "wrong_refrigerator", "QR at the wrong fridge keeps the door shut");
  const open = await scan({ pointId: P, code: qr }, admin);
  ok(open.data.open === true && open.data.items.length === 3, "valid QR opens the door and lists what to take", JSON.stringify(open.data));
  ok((await scan({ pointId: P, code: qr }, admin)).data.reason === "already_collected", "same QR can't open the door twice");
  // Collection is confirmed by the compartment's door-closed event, not by the scan.
  await call("POST", "/locker/events", { pointId: P, type: "door_closed", compartmentId: open.data.compartmentId }, admin);
  mine = (await call("GET", "/orders", null, cust)).data.find((o) => o.id === ord.data.id);
  ok(mine.status === "picked_up" && !!mine.picked_up_at, "order marked collected");
} else console.log("· skipped admin scan checks (set ADMIN_ID to an ADMIN_TG_IDS value)");


// 6. Cancel returns stock
const o2 = (await call("POST", "/orders", { pointId: P, payMethod: "payme", items: [{ productId: "napoleon", variant: "portion", qty: 3 }] }, cust)).data;
ok(await stockOf("napoleon", "portion") === N0 - 5, "3 more portions reserved");
ok((await call("POST", `/orders/${o2.id}/cancel`, null, cust)).status === 200 && await stockOf("napoleon", "portion") === N0 - 2, "cancelling an unpaid order puts portions back");
ok((await call("POST", `/orders/${o2.id}/demo-pay`, null, cust)).status === 409, "a cancelled order can't be paid");

// 6b. Keypad: the 6-digit backup code opens only its own fridge
if (admin) {
  const o3 = (await call("POST", "/orders", { pointId: P, payMethod: "uzum", items: [{ productId: "napoleon", variant: "portion", qty: 1 }] }, cust)).data;
  const code3 = (await call("POST", `/orders/${o3.id}/demo-pay`, null, cust)).data.pin;
  ok((await scan({ pointId: "tsh-yunusobod", code: code3 }, admin)).data.open === false, "backup code doesn't open another fridge");
  ok((await scan({ pointId: P, code: code3 }, admin)).data.open === true, "backup code opens its own fridge");
}

// 7. Partner loads the fridge
const sup = await login(7310, "Dilnoza");
await call("POST", "/provider/apply", { name: "Dilnoza Cakes", phone: "+998 90 111 22 33", regions: ["tashkent"] }, sup);
if (admin) {
  await call("POST", `/admin/suppliers/s-7310/approve`, null, admin);
}
const t2 = await login(7310, "Dilnoza"); // role is now provider
await call("PUT", "/provider/payout", { method: "click", details: { holder: "Dilnoza", phone: "+998 90 111 22 33" } }, t2);
const ph = await (await fetch(API + "/provider/photos", { method: "POST", headers: { "content-type": "image/jpeg", authorization: `Bearer ${t2}` }, body: (() => { const b = new Uint8Array(2048); b.set([0xff, 0xd8, 0xff, 0xe0]); return b; })() })).json();
const base = { category: "cakes", price: 200000, name: { uz: "Pista torti" }, description: { uz: "Pista kremi bilan biskvit tort." }, weight: "1.2 kg", photos: [ph.ref],
  composition: { ingredients: { uz: "Un, tuxum, pista" }, allergens: ["gluten", "eggs", "nuts"], weightG: 1200, portions: 10 } };
ok((await call("POST", "/provider/products", { ...base, sell_whole: false }, t2)).data?.error === "no_sale_mode", "product must be sold at least one way");
ok((await call("POST", "/provider/products", { ...base, sell_portion: true }, t2)).data?.error === "bad_portion_price", "portion sale needs a portion price");
const np = await call("POST", "/provider/products", { ...base, sell_portion: true, portion_price: 22000 }, t2);
ok(np.status === 201, "product with whole + portion submitted", JSON.stringify(np.data));
ok((await call("PUT", "/provider/stock", { pointId: P, productId: np.data.id, variant: "portion", qty: 10 }, t2)).status === 409, "can't load the fridge before approval");
if (admin) {
  await call("POST", `/admin/products/${np.data.id}/approve`, null, admin);
  ok((await call("PUT", "/provider/stock", { pointId: P, productId: np.data.id, variant: "portion", qty: 10 }, t2)).status === 200, "after approval partner loads 10 portions");
  ok((await call("PUT", "/provider/stock", { pointId: P, productId: np.data.id, variant: "kg", qty: 1000 }, t2)).data?.error === "variant_not_sold", "can't load a variant that isn't on sale");
  ok((await call("PUT", "/provider/stock", { pointId: "smk-registan", productId: np.data.id, variant: "whole", qty: 1 }, t2)).data?.error === "bad_point", "can't load a fridge outside the partner's regions");
  ok(await stockOf(np.data.id, "portion") === 10, "customers see 10 portions at Chilonzor");
  ok((await call("PATCH", `/provider/products/${np.data.id}`, { portion_price: 21000, sell_kg: true, kg_price: 160000 }, t2)).data?.review_status === "approved", "changing sale prices doesn't send it back to review");
  ok((await call("GET", "/provider/stock", null, t2)).data.length === 1, "partner sees their fridge stock");
}

console.log(failed ? `\n${failed} FAILED` : "\nAll sales checks passed");
process.exit(failed ? 1 : 0);
