// Pilot tools: real fridges and regions from the admin page; one switch hides the sample catalog.
// Run LAST against local `wrangler dev` (it switches the sample catalog off and back on).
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
const cust = await login(7701, "Aziza");
const catalog = async () => (await call("GET", "/catalog")).data;

try {
  // 1. Status
  const s0 = (await call("GET", "/admin/pilot", null, admin)).data;
  ok(s0.demoCatalog === true && s0.realPoints === 0, "sample catalog is on; no real fridges yet", JSON.stringify(s0));
  ok((await call("GET", "/admin/pilot", null, cust)).status === 403, "only admins see pilot setup");

  // 2. Regions
  ok((await call("POST", "/admin/regions", { name: { uz: "" } }, admin)).data?.error === "name_uz_required", "region needs a name");
  const rg = await call("POST", "/admin/regions", { name: { uz: "Andijon", ru: "Андижан", en: "Andijan" } }, admin);
  ok(rg.status === 201 && rg.data.id === "andijon", "admin adds region Andijon");
  ok((await call("POST", "/admin/regions", { name: { uz: "Andijon" } }, admin)).data?.error === "region_exists", "no duplicate regions");
  ok((await catalog()).regions.some((r) => r.id === "andijon" && r.name.ru === "Андижан"), "new region is in the catalog");

  // 3. Real fridge
  const base = { name: { uz: "Novza metro", ru: "Метро Новза" }, address: { uz: "Chilonzor tumani, Novza metro chiqishi" }, region: "tashkent", kind: "locker", lat: 41.2925, lng: 69.2236, hours: "07:00–23:00", cells: 16 };
  ok((await call("POST", "/admin/points", { ...base, lat: 51.5, lng: -0.12 }, admin)).data?.error === "bad_location", "a location outside Uzbekistan is refused");
  ok((await call("POST", "/admin/points", { ...base, region: "mars" }, admin)).data?.error === "bad_region", "unknown region is refused");
  ok((await call("POST", "/admin/points", { ...base, cells: 0 }, admin)).data?.error === "bad_cells", "cells must be 1–200");
  const np = await call("POST", "/admin/points", base, admin);
  ok(np.status === 201 && np.data.id === "tas-novza-metro", "admin adds a real fridge (id tas-novza-metro)", JSON.stringify(np.data));
  const pt = (await catalog()).points.find((p) => p.id === np.data.id);
  ok(pt && pt.name.ru === "Метро Новза" && pt.name.en === "Novza metro" && pt.cells === 16, "it's on the map with names filled in (English falls back to Uzbek)");
  ok((await call("POST", "/admin/points", base, admin)).data.id === "tas-novza-metro-2", "same name gets a unique id");
  await call("PATCH", "/admin/points/tas-novza-metro-2", { ...base, active: false }, admin);
  ok(!(await catalog()).points.some((p) => p.id === "tas-novza-metro-2"), "a fridge switched off disappears from the map");
  ok((await call("PATCH", "/admin/points/tas-novza-metro", { ...base, hours: "24/7", cells: 20 }, admin)).status === 200, "admin edits hours and cells");
  ok((await catalog()).points.find((p) => p.id === np.data.id).hours === "24/7", "edits show on the map");
  ok((await call("GET", "/admin/points", null, admin)).data.find((p) => p.id === np.data.id)?.is_demo === 0, "admin list marks it as real (not sample)");

  // 4. Real partner stocks the real fridge
  const sup = await login(7710, "Kamola");
  await call("POST", "/provider/apply", { name: "Kamola Bakery", phone: "+998 90 222 11 00", regions: ["tashkent"] }, sup);
  await call("POST", "/admin/suppliers/s-7710/approve", null, admin);
  const t2 = await login(7710, "Kamola");
  await call("PUT", "/provider/payout", { method: "payme", details: { holder: "Kamola", phone: "+998 90 222 11 00" } }, t2);
  const prod = (await submitProduct(call, t2, { name: "Kamola cheesecake", price: 55000, category: "desserts" })).data.id;
  await call("PATCH", `/provider/products/${prod}`, { preorder: false }, t2);
  await call("POST", `/admin/products/${prod}/approve`, null, admin);
  ok((await call("PUT", "/provider/stock", { pointId: np.data.id, productId: prod, variant: "whole", qty: 4 }, t2)).status === 200, "partner loads the new fridge");

  // 5. Switch the sample catalog off
  const s1 = (await call("PUT", "/admin/pilot", { demoCatalog: false }, admin)).data;
  ok(s1.demoCatalog === false && s1.realPoints === 1 && s1.realSuppliers >= 1 && s1.realStock >= 1, "sample catalog off; status counts real fridges, suppliers and stock", JSON.stringify(s1));
  const c1 = await catalog();
  ok(c1.points.length === 1 && c1.points[0].id === np.data.id, "map shows only the real fridge", JSON.stringify(c1.points.map((p) => p.id)));
  ok(!c1.suppliers.some((x) => ["shirin-uy", "malika-bakes", "cookie-lab", "registon-sweets", "buxoro-halva"].includes(x.id)), "sample bakeries are hidden");
  ok(!c1.products.some((p) => p.id === "napoleon") && c1.products.some((p) => p.id === prod), "sample products hidden, real product listed");
  ok((await call("GET", "/stock?point=tsh-chilonzor")).data.length === 0, "sample fridge shows no stock");
  ok((await call("POST", "/orders", { pointId: "tsh-chilonzor", payMethod: "click", items: [{ productId: prod, variant: "whole", qty: 1 }] }, cust)).data?.error === "bad_point", "can't order at a hidden sample fridge");
  ok((await call("POST", "/orders", { pointId: np.data.id, payMethod: "click", items: [{ productId: "napoleon", variant: "whole", qty: 1 }] }, cust)).data?.error?.startsWith("unknown_product"), "can't order a hidden sample product");
  const real = await call("POST", "/orders", { pointId: np.data.id, payMethod: "click", items: [{ productId: prod, variant: "whole", qty: 1 }] }, cust);
  ok(real.status === 201 && real.data.total === 55000, "real order at the real fridge works");
} finally {
  // 6. Back on (other test suites expect the sample catalog)
  const s2 = (await call("PUT", "/admin/pilot", { demoCatalog: true }, admin)).data;
  const c2 = await catalog();
  ok(s2.demoCatalog === true && c2.points.length >= 9 && c2.products.some((p) => p.id === "napoleon"), "switching back on restores the sample catalog");
}

console.log(failed ? `\n${failed} FAILED` : "\nAll pilot checks passed");
process.exit(failed ? 1 : 0);
