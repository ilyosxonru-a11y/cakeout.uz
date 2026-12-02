// Accounts: profile updates, and what supplier staff can see (orders and stock, not money).
import { createHash, createHmac } from "node:crypto";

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

// 1. Profile
const me = await login(8001, "Shahnoza");
ok((await call("PUT", "/me", { phone: "12345" }, me)).data?.error === "bad_phone", "a malformed phone is refused");
ok((await call("PUT", "/me", { lang: "de" }, me)).data?.error === "bad_lang", "only uz / ru for bot messages");
const up = await call("PUT", "/me", { phone: "+998 90 111 22 33", lang: "ru" }, me);
ok(up.status === 200 && up.data.user.phone === "+998901112233" && up.data.user.lang === "ru", "phone saved (normalised) and bot language set");
ok((await call("PUT", "/me", { phone: null }, me)).data.user.phone === null, "phone can be removed");
ok((await call("PUT", "/me", { lang: "uz" })).status === 401, "signed-in users only");

// 2. Staff see orders and stock, not money
const owner = await login(8010, "Kamila");
await call("POST", "/provider/apply", { name: "Kamila Desserts", phone: "+998 90 333 44 55", regions: ["tashkent", "samarkand"] }, owner);
await call("POST", "/admin/suppliers/s-8010/approve", null, admin);
const own = await login(8010, "Kamila");
await call("PUT", "/provider/payout", { method: "click", details: { holder: "Kamila", phone: "+998 90 333 44 55" } }, own);
const inv = (await call("POST", "/provider/staff/invites", null, own)).data;
const staff = await login(8011, "Jasur");
await call("POST", "/staff/claim", { code: inv.code }, staff);
const sm = (await call("GET", "/me", null, staff)).data;
ok(sm.staffOf?.name === "Kamila Desserts" && sm.staffOf.regions.includes("samarkand") && sm.supplier === null, "/me gives staff the supplier's name and regions");
ok((await call("GET", "/provider/overview", null, own)).data.money !== null, "the owner's overview includes money");
const so = (await call("GET", "/provider/overview", null, staff)).data;
ok(so && so.money === null && so.orders, "staff overview has orders but no money", JSON.stringify(so));
ok((await call("GET", "/provider/earnings", null, staff)).data?.error === "owner_only", "staff can't open earnings");
ok((await call("GET", "/provider/staff", null, staff)).data?.error === "owner_only", "staff can't manage the team");
ok((await call("GET", "/provider/documents", null, staff)).data?.error === "owner_only", "staff can't see documents");

console.log(failed ? `\n${failed} FAILED` : "\nAll account checks passed");
process.exit(failed ? 1 : 0);
