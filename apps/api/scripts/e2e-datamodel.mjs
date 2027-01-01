// Data model: supplier suborders, payments + deduplicated payment events, audit log, roles,
// supplier staff accounts and private verification documents.
import { createHash, createHmac } from "node:crypto";
import { submitProduct } from "./helpers.mjs";

const API = process.env.API ?? "http://127.0.0.1:8787";
const BOT_TOKEN = "111111:LOCAL-TEST-TOKEN-not-real";
const WEBHOOK_SECRET = "local-webhook-secret";
let failed = 0;
const ok = (cond, msg, extra = "") => { console.log(`${cond ? "✓" : "✗"} ${msg}${cond ? "" : "  " + extra}`); if (!cond) failed++; };
async function call(method, path, body, token, headers = {}) {
  const res = await fetch(API + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch {}
  return { status: res.status, data };
}
const raw = (path, bytes, type, token) => fetch(API + path, { method: "POST", headers: { "content-type": type, authorization: `Bearer ${token}` }, body: bytes }).then(async (r) => ({ status: r.status, data: await r.json().catch(() => null) }));
function widget(id, first_name) {
  const f = { id, first_name, auth_date: Math.floor(Date.now() / 1000) };
  const check = Object.keys(f).sort().map((k) => `${k}=${f[k]}`).join("\n");
  return { ...f, hash: createHmac("sha256", createHash("sha256").update(BOT_TOKEN).digest()).update(check).digest("hex") };
}
const login = async (id, n) => (await call("POST", "/auth/telegram", widget(id, n))).data.token;
const hook = (update) => fetch(API + "/tg/webhook", { method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": WEBHOOK_SECRET }, body: JSON.stringify(update) });
const superAdmin = (await call("POST", "/auth/dev", { id: 1001, first_name: "Super" })).data.token; // 1001 is in ADMIN_TG_IDS
const cust = await login(7901, "Gavhar");
const P = "tsh-yunusobod";

// A real (non-sample) supplier with a staff member
const owner = await login(7910, "Nilufar");
await call("POST", "/provider/apply", { name: "Nilufar Pishiriqlari", phone: "+998 90 555 66 77", regions: ["tashkent"] }, owner);
await call("POST", "/admin/suppliers/s-7910/approve", null, superAdmin);
const own = await login(7910, "Nilufar");
await call("PUT", "/provider/payout", { method: "bank", details: { holder: "Nilufar", account: "20208000111122223333", mfo: "00014", inn: "123456789" } }, own);
const prod = (await submitProduct(call, own, { name: "Nilufar torti", price: 120000 })).data.id;
await call("POST", `/admin/products/${prod}/approve`, null, superAdmin);

// 1. Suborders
const o = (await call("POST", "/orders", { pointId: P, payMethod: "payme", items: [{ productId: prod, variant: "whole", qty: 1 }, { productId: "tiramisu", variant: "whole", qty: 2 }] }, cust)).data;
const det = async (id) => (await call("GET", `/admin/orders/${id}`, null, superAdmin)).data;
ok(o.total === 120000 + 76000, "two-supplier order created (196 000)");

// 2. Telegram payment: pre-check, then the same successful_payment delivered twice
await hook({ pre_checkout_query: { id: "pq1", from: { id: 7901, first_name: "G" }, invoice_payload: o.id, total_amount: o.total * 100, currency: "UZS" } });
const sp = { message: { chat: { id: 7901, type: "private" }, from: { id: 7901, first_name: "G" }, successful_payment: { invoice_payload: o.id, total_amount: o.total * 100, currency: "UZS", telegram_payment_charge_id: `tgch_${o.id}` } } };
await hook(sp); await hook(sp);
const pay = (await call("GET", `/admin/payments?order=${o.id}`, null, superAdmin)).data;
ok(pay.payments.length === 1 && pay.payments[0].provider === "telegram_payme" && pay.payments[0].amount === 196000 && pay.payments[0].status === "succeeded", "one payment recorded for the order (Telegram → Payme)", JSON.stringify(pay.payments));
const types = pay.events.map((e) => e.type).sort();
ok(types.includes("precheckout_ok") && types.filter((t) => t === "succeeded").length === 1 && types.includes("duplicate"), "events: pre-check ok, succeeded once, the repeat logged as duplicate", types.join(","));
ok((await call("GET", "/orders", null, cust)).data.find((x) => x.id === o.id).status === "paid", "duplicate callback didn't change the paid order");

// 3. Suborders move with supplier actions; refunds update payment + suborder
await call("PATCH", `/provider/orders/${o.id}`, { status: "accepted" }, own);
const sb = async () => (await call("GET", "/provider/suborders", null, own)).data?.find((x) => x.order_id === o.id);
const s1 = await sb();
ok(s1?.status === "accepted" && !!s1.accepted_at && s1.subtotal === 120000, "supplier sees its suborder: accepted, 120 000", JSON.stringify(s1));
await call("POST", `/admin/orders/${o.id}/refund`, { lines: [{ productId: "tiramisu", variant: "whole", qty: 1 }], reason: "Stakan singan" }, superAdmin);
const pay2 = (await call("GET", `/admin/payments?order=${o.id}`, null, superAdmin)).data;
ok(pay2.payments[0].status === "partially_refunded" && pay2.payments[0].refunded_amount === 38000 && pay2.events.some((e) => e.type === "refund" && e.amount === 38000), "refund marks the payment partially refunded (38 000)");

// 4. Audit log
const aud = (await call("GET", `/admin/audit?entity=admin&id=${o.id}`, null, superAdmin)).data;
ok(aud.some((a) => a.action === "POST /admin/orders/:id/refund" && a.actor_id === "1001" && a.status === 200 && a.details?.reason === "Stakan singan"), "refund is in the audit log with who, what and the reason", JSON.stringify(aud[0]));
const payoutLog = (await call("GET", "/admin/audit?entity=supplier", null, superAdmin)).data.find((a) => a.action === "PUT /provider/payout" && a.actor_id === "7910");
ok(payoutLog && payoutLog.details?.details === "•••" && !JSON.stringify(payoutLog).includes("20208000111122223333"), "bank details are masked in the audit log");
ok((await call("GET", "/admin/audit", null, cust)).status === 403, "only admins read the audit log");

// 5. Supplier staff
const inv = (await call("POST", "/provider/staff/invites", null, own)).data;
ok(/^[0-9a-f]{18}$/.test(inv.code) && inv.link.endsWith(`/partner/?staff=${inv.code}`), "owner creates a staff invite link (without a bot it opens the bakery app)");
const staffTok = await login(7911, "Sardor");
ok((await call("POST", "/staff/claim", { code: inv.code }, staffTok)).status === 200, "employee joins with the invite");
ok((await call("POST", "/staff/claim", { code: inv.code }, await login(7912, "Bek"))).status === 404, "the invite is single-use");
ok((await call("GET", "/me", null, staffTok)).data.staffOf?.id === "s-7910", "/me shows which supplier the employee works for");
ok((await call("GET", "/provider/orders", null, staffTok)).data.some((l) => l.id === o.id), "staff sees the supplier's orders");
ok((await call("PUT", "/provider/stock", { pointId: P, productId: prod, variant: "whole", qty: 0 }, staffTok)).status !== 403, "staff can update fridge stock");
ok((await call("PUT", "/provider/payout", { method: "click", details: { holder: "x", phone: "+998 90 000 00 00" } }, staffTok)).data?.error === "owner_only", "staff can't change the payout account");
ok((await call("POST", "/provider/products", {}, staffTok)).data?.error === "owner_only", "staff can't add products");
ok((await call("GET", "/provider/staff", null, own)).data.some((x) => x.tg_id === 7911), "owner sees the employee");
await call("DELETE", "/provider/staff/7911", null, own);
ok((await call("GET", "/provider/orders", null, staffTok)).status === 403, "removed employee loses access");

// 6. Documents (private)
const pdf = new Uint8Array(4000); pdf.set([0x25, 0x50, 0x44, 0x46]); // "%PDF"
ok((await raw("/provider/documents?kind=passport", pdf, "application/pdf", own)).data?.error === "bad_kind", "unknown document type refused");
const doc = await raw("/provider/documents?kind=sanitary", pdf, "application/pdf", own);
ok(doc.status === 201 && doc.data.status === "pending", "owner uploads a sanitary certificate (pending)");
const other = await login(7920, "Begona");
ok((await fetch(`${API}/documents/${doc.data.id}/file`, { headers: { authorization: `Bearer ${other}` } })).status === 404, "another user can't open the file");
ok((await fetch(`${API}/documents/${doc.data.id}/file`)).status === 401, "no public access to documents");
const f = await fetch(`${API}/documents/${doc.data.id}/file`, { headers: { authorization: `Bearer ${superAdmin}` } });
ok(f.status === 200 && f.headers.get("cache-control")?.includes("no-store"), "admin opens it (never cached)");
await call("POST", `/admin/documents/${doc.data.id}/approve`, {}, superAdmin);
ok((await call("GET", "/provider/documents", null, own)).data[0].status === "approved", "owner sees it approved");

// 7. Roles
const plainAdminUser = await login(7930, "Aziz");
ok((await call("POST", "/admin/roles", { tgId: 7930, role: "admin" }, superAdmin)).status === 200, "super admin makes a user admin");
const adminTok = await login(7930, "Aziz");
ok((await call("GET", "/admin/roles", null, adminTok)).status === 200, "the new admin can open admin pages");
ok((await call("POST", "/admin/roles", { tgId: 7931, role: "admin" }, adminTok)).data?.error === "super_admin_only", "only the super admin can create admins");
ok((await call("DELETE", "/admin/roles", { tgId: 1001, role: "admin" }, superAdmin)).data?.error === "cannot_demote_super_admin", "the super admin can't be removed");
await login(7932, "Operator");
await call("POST", "/admin/roles", { tgId: 7932, role: "locker_operator", pointId: P }, adminTok);
const opTok = await login(7932, "Operator");
ok((await call("POST", "/locker/scan", { pointId: P, code: "000000" }, opTok)).status === 200, "locker operator can use the reader at their fridge");
ok((await call("POST", "/locker/scan", { pointId: "tsh-amir", code: "000000" }, opTok)).status === 401, "but not at another fridge");
await call("DELETE", "/admin/roles", { tgId: 7930, role: "admin" }, superAdmin);
ok((await call("GET", "/admin/roles", null, await login(7930, "Aziz"))).status === 403, "removed admin loses access");
void plainAdminUser;

console.log(failed ? `\n${failed} FAILED` : "\nAll data-model checks passed");
process.exit(failed ? 1 : 0);
