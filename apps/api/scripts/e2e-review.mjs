// Product approval flow against a local `wrangler dev` (fake secrets, Telegram dry-run).
import { FAKE_JPEG, submitProduct, uploadPhoto } from "./helpers.mjs";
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
const inCatalog = async (id) => (await call("GET", "/catalog")).data.products.find((p) => p.id === id);

const admin = await dev(1001, "Admin");
const mk = async (id, name) => {
  const t = await dev(id, name);
  await call("POST", "/provider/apply", { name, regions: ["tashkent"] }, t);
  await call("POST", `/admin/suppliers/s-${id}/approve`, null, admin);
  await call("PUT", "/provider/payout", { method: "click", details: { holder: name, phone: "+998 90 555 00 0" + (id % 10) } }, t);
  return t;
};
const sup = await mk(9501, "Gulnora"), other = await mk(9502, "Other");
const cust = await dev(9503, "Buyer");

// Photo upload rules
ok((await fetch(API + "/provider/photos", { method: "POST", headers: { "content-type": "text/plain", authorization: `Bearer ${sup}` }, body: "hello" })).status === 400, "non-image upload is refused");
ok((await fetch(API + "/provider/photos", { method: "POST", headers: { "content-type": "image/jpeg", authorization: `Bearer ${sup}` }, body: new Uint8Array(10) })).status === 400, "tiny/broken image is refused");
ok((await fetch(API + "/provider/photos", { method: "POST", headers: { "content-type": "image/jpeg", authorization: `Bearer ${cust}` }, body: FAKE_JPEG })).status === 403, "customers can't upload product photos");
const ref = await uploadPhoto(sup);
ok(/^ph_[a-z0-9]{16}$/.test(ref), "supplier uploads a photo");
const img = await fetch(`${API}/photo/${ref.slice(3)}`);
ok(img.status === 200 && img.headers.get("content-type") === "image/jpeg" && /immutable/.test(img.headers.get("cache-control") ?? ""), "photo is served publicly with long caching");

// Submission rules
const base = { category: "cakes", price: 150000, name: { uz: "Shokoladli tort" }, description: { uz: "Belgiya shokoladidan tort." }, weight: "1 kg",
  composition: { ingredients: { uz: "Un, shokolad, tuxum" }, allergens: ["gluten", "eggs", "milk"], weightG: 1000, portions: 8 } };
ok((await call("POST", "/provider/products", { ...base, photos: [] }, sup)).data.error === "photo_required", "a photo is required");
ok((await call("POST", "/provider/products", { ...base, photos: [ref], composition: { ...base.composition, ingredients: { uz: "" } } }, sup)).data.error === "ingredients_required", "ingredients are required");
ok((await call("POST", "/provider/products", { ...base, photos: [await uploadPhoto(other)] }, sup)).data.error === "bad_photos", "can't use another supplier's photo");
const p = await call("POST", "/provider/products", { ...base, photos: [ref] }, sup);
ok(p.status === 201 && p.data.review_status === "pending", "complete submission goes to review");
const id = p.data.id;

// Hidden until approved
ok(!(await inCatalog(id)), "pending product is not shown");
ok((await call("POST", "/orders", { pointId: "tsh-amir", payMethod: "click", items: [{ productId: id, qty: 1 }] }, cust)).status === 400, "pending product can't be ordered");
ok((await call("GET", "/admin/products?status=pending", null, admin)).data.some((x) => x.id === id && x.photos[0] === ref && x.supplier === "Gulnora"), "admin sees it in the review list with photos");
ok((await call("GET", "/admin/products", null, sup)).status === 403, "suppliers can't see the review list");

// Reject from Telegram (only admins), supplier sees the reason
await hook({ callback_query: { id: "x1", from: { id: 9502, first_name: "Other" }, data: `rv:r:${id}` } });
ok((await call("GET", "/provider/products", null, sup)).data.find((x) => x.id === id).review_status === "pending", "a non-admin pressing the Telegram button changes nothing");
await hook({ callback_query: { id: "x2", from: { id: 1001, first_name: "Admin" }, data: `rv:r:${id}`, message: { chat: { id: 1001 }, message_id: 5 } } });
const rej = (await call("GET", "/provider/products", null, sup)).data.find((x) => x.id === id);
ok(rej.review_status === "rejected" && rej.review_note, "admin rejects from Telegram; supplier sees status and reason");

// Fix and resubmit → approve on the website
ok((await call("PATCH", `/provider/products/${id}`, { description: { uz: "Belgiya shokoladidan uch qavatli tort, yangi retsept." } }, sup)).data.review_status === "pending", "editing the description resubmits for review");
ok((await call("POST", `/admin/products/${id}/approve`, {}, admin)).data?.ok, "admin approves");
ok((await call("POST", `/admin/products/${id}/approve`, {}, admin)).status === 409, "can't approve twice");
const live = await inCatalog(id);
ok(live && live.photos?.[0] === ref && live.review_status === undefined, "approved product is in the catalog with its photo (review fields not exposed)");

// Price change stays live; content change goes back to review
ok((await call("PATCH", `/provider/products/${id}`, { price: 160000, stock: 5 }, sup)).data.review_status === "approved", "price/stock change doesn't need review");
ok((await inCatalog(id))?.price === 160000, "new price is live immediately");
ok((await call("PATCH", `/provider/products/${id}`, { name: { uz: "Yangi nom" } }, sup)).data.review_status === "pending", "renaming needs review again");
ok(!(await inCatalog(id)), "renamed product is hidden until approved");
ok((await call("PATCH", `/provider/products/${id}`, { photos: [ref, await uploadPhoto(sup)] }, sup)).data.review_status === "pending", "adding a photo also needs review");
await call("POST", `/admin/products/${id}/approve`, {}, admin);
ok((await inCatalog(id))?.photos?.length === 2, "after approval: live with 2 photos");

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll review checks passed");
process.exit(failed ? 1 : 0);
