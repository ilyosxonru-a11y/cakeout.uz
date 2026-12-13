// Refunds: admin refunds lines or whole orders; ledger, stock, door and views follow.
// Run against local `wrangler dev`: node scripts/e2e-refunds.mjs
import { createHash, createHmac } from "node:crypto";
import { submitProduct } from "./helpers.mjs";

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
const admin = (await call("POST", "/auth/dev", { id: 1001, first_name: "Admin" })).data.token;
const cust = await login(7501, "Malika");
const P = "tsh-sergeli";
const stock = async (pid, v) => ((await call("GET", `/stock?point=${P}`)).data.find((r) => r.product_id === pid && r.variant === v)?.qty ?? 0);
const bal = async (type, id) => ((await call("GET", "/admin/balances", null, admin)).data.find((r) => r.party_type === type && r.party_id === id)?.pending ?? 0);
const scan = (code, point = P) => call("POST", "/locker/scan", { pointId: point, code }, admin);
const order = async (items) => {
  const o = (await call("POST", "/orders", { pointId: P, payMethod: "click", items }, cust)).data;
  const qr = (await call("POST", `/orders/${o.id}/demo-pay`, null, cust)).data.qr;
  return { ...o, qr };
};
const refund = (id, body, tok = admin) => call("POST", `/admin/orders/${id}/refund`, body, tok);

// 1. Partial refund of one portion, put back in the fridge
const n0 = await stock("napoleon", "portion");
const shirin0 = await bal("supplier", "shirin-uy"), cake0 = await bal("platform", "cakeout"), own0 = await bal("point_owner", P), lab0 = await bal("supplier", "cookie-lab");
const o1 = await order([{ productId: "napoleon", variant: "portion", qty: 2 }, { productId: "choco-cookie", variant: "kg", qty: 5 }]);
ok(o1.total === 36000 + 62500 && !!o1.qr, "order paid: 2 Napoleon portions + 500 g cookies = 98 500");
const shirin1 = await bal("supplier", "shirin-uy");
ok(shirin1 - shirin0 === 36000 - 720 || shirin1 - shirin0 === 36000 - 360, "supplier balance went up by its share", String(shirin1 - shirin0));
ok((await refund(o1.id, { lines: [{ productId: "napoleon", variant: "portion", qty: 1 }], reason: "x" })).data?.error === "reason_required", "a reason is required");
ok((await refund(o1.id, { lines: [{ productId: "napoleon", variant: "portion", qty: 1 }], reason: "Porsiya ezilgan" }, cust)).status === 403, "customers can't refund");
ok((await refund(o1.id, { lines: [{ productId: "napoleon", variant: "portion", qty: 3 }], reason: "Porsiya ezilgan" })).data?.error?.startsWith("too_much"), "can't refund more than was bought");
const r1 = await refund(o1.id, { lines: [{ productId: "napoleon", variant: "portion", qty: 1 }], reason: "Porsiya ezilgan", restock: true });
ok(r1.status === 200 && r1.data.amount === 18000 && r1.data.status === "paid", "refund 1 portion: 18 000, order stays paid", JSON.stringify(r1.data));
ok(await stock("napoleon", "portion") === n0 - 1, "the portion went back into the fridge (2 taken, 1 returned)");
const d1 = (await call("GET", `/admin/orders/${o1.id}`, null, admin)).data;
ok(d1.refunded_amount === 18000 && d1.refunds.length === 1 && d1.refunds[0].method === "demo", "admin sees the refund (demo money, nothing to send back)");
ok(d1.items.find((i) => i.product_id === "napoleon").refunded_qty === 1, "line shows 1 refunded");
const shirin2 = await bal("supplier", "shirin-uy"), cake2 = await bal("platform", "cakeout"), own2 = await bal("point_owner", P), lab2 = await bal("supplier", "cookie-lab");
ok(shirin1 - shirin2 === 18000 - 180 - 180 || shirin1 - shirin2 === 18000 - 180, "supplier balance reduced by its share of 18 000", String(shirin1 - shirin2));
ok((cake2 + own2 + shirin2 + lab2) - (cake0 + own0 + shirin0 + lab0) === 98500 - 18000, "all parties together are owed exactly 98 500 − 18 000");
const mine = (await call("GET", "/orders", null, cust)).data.find((o) => o.id === o1.id);
ok(mine.refunded_amount === 18000 && mine.items.find((i) => i.variant === "portion").refunded_qty === 1, "customer sees the refund in My orders");

// 2. Door gives only what's left; refund after pickup doesn't restock
const open = await scan(o1.qr);
await call("POST", "/locker/events", { pointId: P, type: "door_closed", compartmentId: open.data.compartmentId }, admin); // customer took it
ok(open.data.open && open.data.items.find((i) => i.variant === "portion").qty === 1, "door opens and lists 1 portion (not 2)", JSON.stringify(open.data));
const c0 = await stock("choco-cookie", "kg");
const r2 = await refund(o1.id, { lines: [{ productId: "choco-cookie", variant: "kg", qty: 2 }], reason: "Kam tortilgan", restock: true });
ok(r2.status === 200 && r2.data.amount === 25000, "refund 200 g after pickup: 25 000");
ok(await stock("choco-cookie", "kg") === c0, "nothing is put back after pickup");

// 3. Whole-order refund closes the QR
const o2 = await order([{ productId: "tiramisu", variant: "whole", qty: 1 }]);
const t0 = await stock("tiramisu", "whole");
const r3 = await refund(o2.id, { all: true, reason: "Mijoz so'rovi", restock: true });
ok(r3.data.status === "refunded" && r3.data.amount === 38000, "full refund: order refunded");
ok(await stock("tiramisu", "whole") === t0 + 1, "tiramisu back in the fridge");
ok((await scan(o2.qr)).data.reason === "refunded", "refunded order's QR keeps the door shut");
ok((await refund(o2.id, { all: true, reason: "Yana" })).data?.error === "not_refundable", "can't refund twice");

// 4. Supplier rejects → order appears in the refund queue; refund has no ledger effect for that supplier
const sup = await login(7510, "Lola");
await call("POST", "/provider/apply", { name: "Lola Tortlari", phone: "+998 90 777 88 99", regions: ["tashkent"] }, sup);
await call("POST", "/admin/suppliers/s-7510/approve", null, admin);
const t2 = await login(7510, "Lola");
await call("PUT", "/provider/payout", { method: "click", details: { holder: "Lola", phone: "+998 90 777 88 99" } }, t2);
const np = (await submitProduct(call, t2, { name: "Lola torti", price: 150000 })).data;
await call("POST", `/admin/products/${np.id}/approve`, null, admin);
const o3 = await order([{ productId: np.id, variant: "whole", qty: 1 }, { productId: "eclairs", variant: "whole", qty: 1 }]);
const lola0 = await bal("supplier", "s-7510");
ok(lola0 > 0, "new supplier has a pending balance from the order");
await call("PATCH", `/provider/orders/${o3.id}`, { status: "rejected" }, t2);
ok(await bal("supplier", "s-7510") === 0, "supplier rejects its part → its share is cancelled");
const q = (await call("GET", "/admin/refunds", null, admin)).data;
ok(q.queue.some((x) => x.id === o3.id), "order is in the refund queue");
ok(q.recent.length >= 3, "recent refunds are listed");
const r4 = await refund(o3.id, { lines: [{ productId: np.id, variant: "whole", qty: 1 }], reason: "Qandolatchi tayyorlay olmadi" });
ok(r4.data.amount === 150000 && r4.data.status === "paid", "refund the rejected cake; éclairs stay");
ok(await bal("supplier", "s-7510") === 0, "no double deduction for a part that was already cancelled");
ok(!(await call("GET", "/admin/refunds", null, admin)).data.queue.some((x) => x.id === o3.id), "order leaves the queue");
const pl = (await call("GET", "/provider/orders", null, t2)).data.find((l) => l.id === o3.id);
ok(pl?.refunded_qty === 1, "supplier sees the line as refunded");

// 5. Unknown order
ok((await refund("ZZZZZZZZ", { all: true, reason: "test" })).status === 404, "unknown order is 404");

console.log(failed ? `\n${failed} FAILED` : "\nAll refund checks passed");
process.exit(failed ? 1 : 0);
