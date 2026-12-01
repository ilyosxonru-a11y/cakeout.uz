import { submitProduct } from "./helpers.mjs";
// Refrigerator owners: contracts, invite links, splits, rent, monthly reports (local wrangler dev).
const API = process.env.API ?? "http://127.0.0.1:8787";
let failed = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "✓" : "✗"} ${m}${c ? "" : "  " + x}`); if (!c) failed++; };
const call = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let d = null; try { d = await r.json(); } catch {}
  return { status: r.status, data: d };
};
const dev = async (id, name) => (await call("POST", "/auth/dev", { id, first_name: name })).data.token;
const hook = (u) => fetch(API + "/tg/webhook", { method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "local-webhook-secret" }, body: JSON.stringify(u) });
const pay = (orderId, total) => hook({ message: { chat: { id: 9100, type: "private" }, from: { id: 9100, first_name: "C" }, successful_payment: { invoice_payload: orderId, total_amount: total * 100, currency: "UZS", telegram_payment_charge_id: "ch_" + orderId } } });

const admin = await dev(1001, "Admin");
const sup = await dev(9200, "Zarina");
await call("POST", "/provider/apply", { name: "Zarina Cakes", regions: ["tashkent"] }, sup);
await call("POST", "/admin/suppliers/s-9200/approve", null, admin);
await call("PUT", "/provider/payout", { method: "click", details: { holder: "Zarina", phone: "+998 90 222 33 44" } }, sup);
const prod = (await submitProduct(call, sup, { price: 100000 })).data.id;
await call("POST", `/admin/products/${prod}/approve`, {}, admin);
const cust = await dev(9100, "Customer");

// Contracts
ok((await call("PUT", "/admin/points/tsh-yunusobod/contract", { type: "percent", feeBp: 200 }, admin)).data?.ok, "admin: Yunusobod on 2% of sales");
ok((await call("PUT", "/admin/points/tsh-sergeli/contract", { type: "rent", rentMonthly: 0 }, admin)).data?.error === "bad_rent", "rent must be a positive amount");
ok((await call("PUT", "/admin/points/tsh-sergeli/contract", { type: "rent", rentMonthly: 1500000 }, admin)).data?.ok, "admin: Sergeli on 1 500 000/month rent");
ok((await call("PUT", "/admin/points/tsh-yunusobod/contract", { type: "percent" }, cust)).status === 403, "only admins set contracts");

// Invite links → owner claims through the bot
const inv1 = (await call("POST", "/admin/points/tsh-yunusobod/invite", null, admin)).data;
ok(/^https:\/\/t\.me\/CakeOutUzBot\?start=own_[a-z0-9]{12}$/.test(inv1.link), "invite link is a bot deep link", inv1.link);
await hook({ message: { chat: { id: 9300, type: "private" }, from: { id: 9300, first_name: "Rustam", language_code: "uz" }, text: `/start own_${inv1.code}` } });
const inv2 = (await call("POST", "/admin/points/tsh-sergeli/invite", null, admin)).data;
await hook({ message: { chat: { id: 9300, type: "private" }, from: { id: 9300, first_name: "Rustam", language_code: "uz" }, text: `/start own_${inv2.code}` } });
const owner = await dev(9300, "Rustam");
ok((await call("GET", "/me", null, owner)).data.owner?.points === 2, "owner is linked to both refrigerators");
const stranger = await dev(9400, "Stranger");
ok((await call("POST", "/owner/claim", { code: inv1.code }, stranger)).status === 404, "an invite works only once");
ok((await call("GET", "/owner/summary", null, stranger)).status === 403, "non-owners have no owner summary");

// Sales at each point
const o1 = (await call("POST", "/orders", { pointId: "tsh-yunusobod", payMethod: "click", items: [{ productId: prod, qty: 1 }] }, cust)).data;
await pay(o1.id, o1.total);
const o2 = (await call("POST", "/orders", { pointId: "tsh-sergeli", payMethod: "payme", items: [{ productId: prod, qty: 1 }] }, cust)).data;
await pay(o2.id, o2.total);

const s = (await call("GET", "/owner/summary", null, owner)).data;
const amir = s.points.find((p) => p.id === "tsh-yunusobod"), chil = s.points.find((p) => p.id === "tsh-sergeli");
ok(amir.contract.type === "percent" && amir.contract.feeBp === 200 && chil.contract.type === "rent" && chil.contract.rentMonthly === 1500000, "owner sees both contracts");
ok(s.thisMonth.percent === 2000, "2% of the 100 000 sale at Yunusobod = 2 000", JSON.stringify(s.thisMonth));
ok(s.thisMonth.rent === 1500000, "this month's rent 1 500 000 accrued for Sergeli");
ok(s.thisMonth.income === 1502000 && s.balance.pending === 1502000, "owner balance and this month's income: 1 502 000");
ok(s.thisMonth.sales === 200000 && s.thisMonth.orders === 2, "owner sees sales through their refrigerators (200 000, 2 orders)");
ok(s.monthly.length === 12, "12-month history");
ok(s.payoutReady === false, "payout account not connected yet");
ok((await call("PUT", "/owner/payout", { method: "bank", details: { holder: "Rustam Aliyev", account: "20208000999988887777", mfo: "00014", inn: "123456789" } }, owner)).data?.payout?.account === "•••• 7777", "owner connects a bank account (masked)");
ok((await call("GET", "/owner/summary", null, owner)).data.payoutReady === true, "payout ready for both points");

// Supplier and CakeOut monthly views
const sm = (await call("GET", "/provider/monthly", null, sup)).data.at(-1);
ok(sm.sales === 200000 && sm.platformFee === 1000 + 2000 && sm.ownerFee === 2000 && sm.net === 98000 + 97000, "supplier month: sales 200 000, CakeOut 3 000, refrigerator 2 000, net 195 000", JSON.stringify(sm));
const rep = (await call("GET", "/admin/report", null, admin)).data.at(-1);
ok(rep.platformIncome >= 3000 && rep.rent >= 1500000 && rep.net === rep.platformIncome - rep.rent, "CakeOut report: fee income, rent cost and net for the month", JSON.stringify(rep));
ok((await call("GET", "/admin/report", null, owner)).status === 403, "report is admin-only");

// Admin pays the owner
const bal = (await call("GET", "/admin/balances", null, admin)).data;
ok(bal.find((r) => r.party_type === "point_owner" && r.party_id === "tsh-sergeli")?.pending === 1500000, "admin balances include the rent owed");
await call("POST", "/admin/payouts/mark-paid", { partyType: "point_owner", partyId: "tsh-sergeli" }, admin);
const s2 = (await call("GET", "/owner/summary", null, owner)).data;
ok(s2.balance.pending === 2000 && s2.balance.paidOut === 1500000 && s2.thisMonth.paidOut === 1500000, "after payout the owner sees rent as paid, 2 000 still pending");

await hook({ message: { chat: { id: 9300, type: "private" }, from: { id: 9300, first_name: "Rustam", language_code: "ru" }, text: "/owner" } });
console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll owner checks passed");
process.exit(failed ? 1 : 0);
