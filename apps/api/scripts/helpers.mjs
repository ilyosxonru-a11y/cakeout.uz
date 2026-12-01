// Shared e2e helpers: upload a (fake) photo and submit a complete product for review.
const API = process.env.API ?? "http://127.0.0.1:8787";
export const FAKE_JPEG = (() => { const b = new Uint8Array(2048); b.set([0xff, 0xd8, 0xff, 0xe0]); return b; })();

export async function uploadPhoto(token) {
  const r = await fetch(API + "/provider/photos", { method: "POST", headers: { "content-type": "image/jpeg", authorization: `Bearer ${token}` }, body: FAKE_JPEG });
  return (await r.json()).ref;
}

export async function submitProduct(call, token, { name = "Test tort", price = 100000, category = "cakes" } = {}) {
  const ref = await uploadPhoto(token);
  return call("POST", "/provider/products", {
    category, price, name: { uz: name }, description: { uz: "Mazali test torti, uch qavatli." }, weight: "1 kg", preorder: true, photos: [ref],
    composition: { ingredients: { uz: "Un, tuxum, shakar" }, allergens: ["gluten", "eggs"], weightG: 1000, portions: 8 },
  }, token);
}
