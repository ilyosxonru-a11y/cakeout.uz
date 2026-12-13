// End-to-end check against a local `wrangler dev` (uses the fake secrets in .dev.vars).
// Run: node scripts/e2e.mjs   (API at http://127.0.0.1:8787)
import { createHash, createHmac } from "node:crypto";
import { submitProduct } from "./helpers.mjs";

const API = process.env.API ?? "http://127.0.0.1:8787";
const BOT_TOKEN = "111111:LOCAL-TEST-TOKEN-not-real";
const WEBHOOK_SECRET = "local-webhook-secret";
let failed = 0;
const ok = (cond, msg, extra = "") => { console.log(`${cond ? "✓" : "✗"} ${msg}${cond ? "" : "  " + extra}`); if (!cond) failed++; };

async function call(method, path, body, token) {
  const res = await fetch(API + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}
function widget(id, first_name, username) {
  const f = { id, first_name, username, auth_date: Math.floor(Date.now() / 1000) };
  const check = Object.keys(f).sort().map((k) => `${k}=${f[k]}`).join("\n");
  const hash = createHmac("sha256", createHash("sha256").update(BOT_TOKEN).digest()).update(check).digest("hex");
  return { ...f, hash };
}
const login = async (id, name, username) => (await call("POST", "/auth/telegram", widget(id, name, username))).data;
const hook = (update, secret = WEBHOOK_SECRET) =>
  fetch(API + "/tg/webhook", { method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": secret }, body: JSON.stringify(update) });
const from = (id) => ({ id, first_name: "T", language_code: "uz" });

// 1. Catalog
const cat = (await call("GET", "/catalog")).data;
ok(cat.points.length === 8 && cat.products.length === 12 && cat.suppliers.length === 5, "catalog: 8 points, 12 products, 5 suppliers", JSON.stringify([cat.points.length, cat.products.length, cat.suppliers.length]));
ok(cat.products[0].name.uz && typeof cat.products[0].preorder === "boolean", "catalog: localized names parsed");

// 2. Auth
const bad = await call("POST", "/auth/telegram", { ...widget(2002, "Ali", "ali"), hash: "0".repeat(64) });
ok(bad.status === 401, "login with a forged hash is rejected");
const cust = await login(2002, "Ali", "ali");
ok(!!cust?.token && cust.user.role === "customer", "customer signs in with Telegram");
ok((await call("GET", "/me", null, cust.token)).data.user.tg_id === 2002, "/me returns the signed-in user");
ok((await call("GET", "/me")).status === 401, "/me without a session is 401");
ok((await call("GET", "/provider/products", null, cust.token)).status === 403, "customer can't use partner endpoints");

// 3. Orders
const notHere = await call("POST", "/orders", { pointId: "tsh-chilonzor", payMethod: "click", items: [{ productId: "macarons", qty: 1 }] }, cust.token);
ok(notHere.status === 400 && /not_at_point/.test(notHere.data.error), "can't order a product that isn't delivered to the point");
const ord = await call("POST", "/orders", { pointId: "tsh-chilonzor", payMethod: "click", items: [{ productId: "medovik", qty: 1 }, { productId: "choco-cookie", qty: 2 }] }, cust.token);
ok(ord.status === 201 && ord.data.total === 165000 + 2 * 45000, "order created with server-side total 255 000", JSON.stringify(ord.data));
ok(/start=pay_[A-Z0-9]{8}$/.test(ord.data.payUrl) || /\/pay\/\?order=[A-Z0-9]{8}&method=click$/.test(ord.data.payUrl), "order returns a payment link (bot invoice, or demo pay page)");
const orderId = ord.data.id;

// 4. Bot webhook + payment
ok((await hook({ message: { chat: { id: 2002, type: "private" }, from: from(2002), text: `/start pay_${orderId}` } }, "wrong")).status === 403, "webhook rejects a wrong secret");
ok((await hook({ message: { chat: { id: 2002, type: "private" }, from: from(2002), text: `/start pay_${orderId}` } })).status === 200, "bot handles /start pay_<id> (invoice in dry-run log)");
ok((await hook({ pre_checkout_query: { id: "q1", from: from(2002), invoice_payload: orderId, total_amount: 1, currency: "UZS" } })).status === 200, "pre-checkout with a wrong amount is answered (declined in log)");
await hook({ message: { chat: { id: 2002, type: "private" }, from: from(2002), successful_payment: { invoice_payload: orderId, total_amount: 25500000, currency: "UZS", telegram_payment_charge_id: "ch_1" } } });
let mine = (await call("GET", "/orders", null, cust.token)).data;
ok(mine[0].id === orderId && mine[0].status === "paid", "successful payment marks the order paid");
ok(ord.data.demo ? !!mine[0].qr && !!mine[0].pickup_code : mine[0].pickup_code === null, ord.data.demo ? "demo mode: QR shown right after payment" : "pickup code stays hidden until ready");

// 5. Partner onboarding
const prov = await login(3003, "Dilnoza", "dilnoza_bakes");
const app1 = await call("POST", "/provider/apply", { name: "Dilnoza Bakes", phone: "+998900000000", regions: ["tashkent"] }, prov.token);
ok(app1.status === 201 && app1.data.status === "pending", "baker applies as a partner (pending)");
ok((await call("POST", "/provider/apply", { name: "Again" }, prov.token)).status === 409, "duplicate application is refused");
ok((await call("GET", "/provider/products", null, prov.token)).status === 403, "pending partner can't manage products yet");
const admin = await login(1001, "Admin", "admin");
ok(admin.user.role === "admin", "ADMIN_TG_IDS user becomes admin");
const pending = (await call("GET", "/admin/suppliers?status=pending", null, admin.token)).data;
ok(pending.some((s) => s.id === "s-3003"), "admin sees the pending application");
ok((await call("POST", "/admin/suppliers/s-3003/approve", null, cust.token)).status === 403, "non-admin can't approve");
ok((await call("POST", "/admin/suppliers/s-3003/approve", null, admin.token)).data.status === "approved", "admin approves the partner");
ok((await call("GET", "/me", null, prov.token)).data.user.role === "provider", "approved baker gets the provider role");

// 6. Partner products
const np = await submitProduct(call, prov.token, { name: "Pista torti", price: 199000 });
ok(np.status === 201 && np.data.review_status === "pending", "partner submits a product (goes to review)");
ok(!(await call("GET", "/catalog")).data.products.some((p) => p.id === np.data.id), "pending product is not in the catalog");
ok((await call("POST", `/admin/products/${np.data.id}/approve`, {}, admin.token)).data?.ok, "admin approves the product");
ok((await call("POST", "/provider/products", { category: "cakes", name: { uz: "X" }, price: -5 }, prov.token)).status === 400, "invalid price is rejected");
ok((await call("PATCH", "/provider/products/medovik", { price: 1 }, prov.token)).status === 404, "partner can't edit another supplier's product");
ok((await call("PATCH", `/provider/products/${np.data.id}`, { price: 189000 }, prov.token)).data?.ok, "partner edits own price");
ok(!(await call("GET", "/catalog")).data.products.some((p) => p.id === np.data.id), "product stays hidden until the partner connects a payout account");
ok((await call("POST", "/orders", { pointId: "tsh-amir", payMethod: "click", items: [{ productId: np.data.id, qty: 1 }] }, cust.token)).status === 400, "can't order from a partner without a payout account");
ok((await call("PUT", "/provider/payout", { method: "bank", details: { holder: "Dilnoza Bakes", account: "123", mfo: "00014", inn: "305123456" } }, prov.token)).data.error === "bad_account", "invalid bank account is rejected");
const po1 = await call("PUT", "/provider/payout", { method: "bank", details: { holder: "Dilnoza Bakes MChJ", account: "20208000123456789012", mfo: "00014", inn: "305123456" } }, prov.token);
ok(po1.data?.payout?.account === "•••• 9012", "partner connects a bank account (shown masked)");
ok((await call("GET", "/me", null, prov.token)).data.supplier.payout_ready === true && !("payout_details" in (await call("GET", "/me", null, prov.token)).data.supplier), "/me reports payout ready and never returns full details");
ok((await call("GET", "/catalog")).data.products.some((p) => p.id === np.data.id && p.price === 189000), "new product appears in the public catalog");

// 7. Order with the partner's product → partner marks ready → customer gets the code
const o2 = (await call("POST", "/orders", { pointId: "tsh-amir", payMethod: "payme", items: [{ productId: np.data.id, qty: 1 }] }, cust.token)).data;
await hook({ message: { chat: { id: 2002, type: "private" }, from: from(2002), successful_payment: { invoice_payload: o2.id, total_amount: 18900000, currency: "UZS", telegram_payment_charge_id: "ch_2" } } });
const po = (await call("GET", "/provider/orders", null, prov.token)).data;
ok(po.some((r) => r.id === o2.id && r.supplier_status === "new"), "partner sees the paid order");
await hook({ callback_query: { id: "cb1", from: from(2002), data: `rdy:${o2.id}:s-3003` } });
mine = (await call("GET", "/orders", null, cust.token)).data;
ok(mine.find((o) => o.id === o2.id).status === "paid", "a stranger pressing the partner's Telegram button changes nothing");
ok((await call("PATCH", `/provider/orders/${o2.id}`, { status: "ready" }, prov.token)).data?.ok, "partner marks the order ready");
ok((await call("GET", "/orders", null, cust.token)).data.find((o) => o.id === o2.id).status === "preparing", "prepared, but not ready until it's in the fridge");
const ld = (await call("POST", "/operator/load", { orderId: o2.id }, admin.token)).data;
await call("POST", "/locker/events", { pointId: "tsh-amir", type: "door_closed", compartmentId: ld.compartmentId }, admin.token);
mine = (await call("GET", "/orders", null, cust.token)).data;
const done = mine.find((o) => o.id === o2.id);
ok(done.status === "ready" && /^\d{6}$/.test(done.pickup_code) && done.cell === ld.label, "loaded into the fridge → ready, with compartment and 6-digit code");

// 8. Money split: 1% platform, 1% refrigerator owner, rest to the supplier; rates frozen per order
const bal = async () => (await call("GET", "/admin/balances", null, admin.token)).data;
const part = (b, type, id) => b.find((r) => r.party_type === type && r.party_id === id);
const b1 = await bal();
ok(part(b1, "supplier", "s-3003")?.pending === 189000 - 1890 - 1890, "supplier is owed 185 220 for a 189 000 order", JSON.stringify(part(b1, "supplier", "s-3003")));
ok(part(b1, "point_owner", "tsh-amir")?.pending === 1890, "refrigerator owner (Amir Temur point) gets 1% = 1 890");
ok(part(b1, "platform", "cakeout")?.pending >= 1890, "platform gets its 1%");
const firstOrder = part(b1, "supplier", "medovik") ; void firstOrder;
ok(((await call("GET", "/provider/earnings", null, prov.token)).data.pending?.amount) === 185220, "partner sees 185 220 pending in earnings");

ok((await call("PUT", "/admin/settings", { platformBp: 4000, pointOwnerBp: 2000 }, admin.token)).data.error === "fees_too_high", "fees above 50% total are refused");
ok((await call("PUT", "/admin/settings", { platformBp: 250, pointOwnerBp: 50 }, cust.token)).status === 403, "only admins can change fees");
ok((await call("PUT", "/admin/settings", { platformBp: 250, pointOwnerBp: 50 }, admin.token)).data.platformBp === 250, "admin changes fees to 2.5% + 0.5%");
const o3 = (await call("POST", "/orders", { pointId: "tsh-amir", payMethod: "click", items: [{ productId: np.data.id, qty: 1 }] }, cust.token)).data;
await hook({ message: { chat: { id: 2002, type: "private" }, from: from(2002), successful_payment: { invoice_payload: o3.id, total_amount: 18900000, currency: "UZS", telegram_payment_charge_id: "ch_3" } } });
await hook({ message: { chat: { id: 2002, type: "private" }, from: from(2002), successful_payment: { invoice_payload: o3.id, total_amount: 18900000, currency: "UZS", telegram_payment_charge_id: "ch_3" } } });
const b2 = await bal();
ok(part(b2, "supplier", "s-3003").pending === 185220 + (189000 - 4725 - 945), "new order uses the new rates (supplier +183 330); the old order keeps its 1%+1%");
ok(part(b2, "point_owner", "tsh-amir").pending === 1890 + 945, "refrigerator owner +945 (0.5%), counted once despite a repeated payment webhook");

ok((await call("PATCH", `/provider/orders/${o3.id}`, { status: "rejected" }, prov.token)).data?.ok, "partner rejects the new order");
const b3 = await bal();
ok(part(b3, "supplier", "s-3003").pending === 185220 && part(b3, "point_owner", "tsh-amir").pending === 1890, "rejected part's shares are cancelled");

ok((await call("PUT", "/admin/points/tsh-amir/owner", { name: "Amir Temur Kiosk MChJ", method: "click", details: { holder: "Amir Temur Kiosk", phone: "+998 90 111 22 33" } }, admin.token)).data?.ok, "admin sets the refrigerator owner with a Click wallet");
ok((await call("GET", "/admin/points", null, admin.token)).data.find((p) => p.id === "tsh-amir").owner_payout.phone === "•••• 2233", "owner payout shown masked");
ok((await call("POST", "/admin/payouts/mark-paid", { partyType: "supplier", partyId: "s-3003" }, admin.token)).data.rows >= 1, "admin marks the supplier as paid out");
const b4 = await bal();
ok(part(b4, "supplier", "s-3003").pending === 0 && part(b4, "supplier", "s-3003").paid_out === 185220, "balance moves from pending to paid out");
await call("PUT", "/admin/settings", { platformBp: 100, pointOwnerBp: 100 }, admin.token);

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
