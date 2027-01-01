// Demo data. In Phase 1 this comes from the backend API.

// uz = Uzbek (Latin), cy = Uzbek (Cyrillic), ru = Russian, en = English
export type Lang = "uz" | "cy" | "ru" | "en";
export const LANGS: { id: Lang; label: string; name: string; html: string }[] = [
  { id: "uz", label: "UZ", name: "O'zbekcha", html: "uz-Latn" },
  { id: "cy", label: "ЎЗ", name: "Ўзбекча", html: "uz-Cyrl" },
  { id: "ru", label: "RU", name: "Русский", html: "ru" },
  { id: "en", label: "EN", name: "English", html: "en" },
];
/** Uzbek Cyrillic is generated from `uz` (see translit.ts); `cy` overrides it where the auto version is wrong. */
export type L10n = { uz: string; ru: string; en: string; cy?: string };

export type Region = { id: string; name: L10n };
export type Category = { id: string; photo: string; name: L10n; emoji: string };

export type PickupPoint = {
  id: string;
  region: string;
  kind: "locker" | "kiosk";
  name: L10n;
  address: L10n;
  lat: number;
  lng: number;
  hours: string;
  cells?: number; // compartments
};

export type Supplier = {
  id: string;
  name: string;
  regions: string[];
  rating: number;
  orders: number;
  cutoffHour: number; // pre-orders placed before this hour are ready next morning
  closed?: boolean; // takes no new orders to bake right now; what is in the fridges is still for sale
  daysOff?: number[]; // 1 = Monday … 7 = Sunday
};

export type Product = {
  id: string;
  photo: string; // main photo: Unsplash id (demo) or "ph_<id>" uploaded by the partner
  photos?: string[]; // all photos, main first
  supplier: string;
  category: string;
  name: L10n;
  description: L10n;
  price: number; // UZS
  weight: string;
  preorder: boolean; // true = made to order, false = ready stock
  emoji: string;
  hue: number; // card colour
  rating?: number | null; // average of customers' ratings
  ratings?: number; // how many
};

export const regions: Region[] = [
  { id: "tashkent", name: { uz: "Toshkent", ru: "Ташкент", en: "Tashkent" } },
  { id: "samarkand", name: { uz: "Samarqand", ru: "Самарканд", en: "Samarkand" } },
  { id: "bukhara", name: { uz: "Buxoro", ru: "Бухара", en: "Bukhara" } },
  { id: "fergana", name: { uz: "Farg'ona", ru: "Фергана", en: "Fergana" } },
];

export const categories: Category[] = [
  { id: "cakes", photo: "1586788680434-30d324b2d46f", name: { uz: "Tortlar", ru: "Торты", en: "Cakes" }, emoji: "🎂" },
  { id: "desserts", photo: "1714385905983-6f8e06fffae1", name: { uz: "Desertlar", ru: "Десерты", en: "Desserts" }, emoji: "🍰" },
  { id: "cookies", photo: "1499636136210-6f4ee915583e", name: { uz: "Pechenyelar", ru: "Печенье", en: "Cookies" }, emoji: "🍪" },
  { id: "national", photo: "1767796775779-5c39039afb06", name: { uz: "Milliy shirinliklar", ru: "Национальные сладости", en: "Traditional sweets" }, emoji: "🥮" },
];

export const points: PickupPoint[] = [
  { id: "tsh-chilonzor", region: "tashkent", kind: "locker", name: { uz: "Chilonzor metro", ru: "Метро Чиланзар", en: "Chilanzar metro" }, address: { uz: "Chilonzor tumani, metro chiqishi", ru: "Чиланзарский р-н, выход метро", en: "Chilanzar district, metro exit" }, lat: 41.2756, lng: 69.2034, hours: "07:00–23:00" },
  { id: "tsh-yunusobod", region: "tashkent", kind: "locker", name: { uz: "Yunusobod, Mega Planet", ru: "Юнусабад, Mega Planet", en: "Yunusabad, Mega Planet" }, address: { uz: "Amir Temur ko'chasi", ru: "ул. Амира Темура", en: "Amir Temur street" }, lat: 41.3672, lng: 69.2869, hours: "09:00–22:00" },
  { id: "tsh-amir", region: "tashkent", kind: "kiosk", name: { uz: "Amir Temur xiyoboni", ru: "Сквер Амира Темура", en: "Amir Temur Square" }, address: { uz: "Markaz, xiyobon yonida", ru: "Центр, рядом со сквером", en: "City center, next to the square" }, lat: 41.3111, lng: 69.2797, hours: "08:00–22:00" },
  { id: "tsh-sergeli", region: "tashkent", kind: "locker", name: { uz: "Sergeli bozori", ru: "Сергелийский базар", en: "Sergeli bazaar" }, address: { uz: "Sergeli tumani", ru: "Сергелийский р-н", en: "Sergeli district" }, lat: 41.2266, lng: 69.2189, hours: "24/7" },
  { id: "smk-registan", region: "samarkand", kind: "kiosk", name: { uz: "Registon", ru: "Регистан", en: "Registan" }, address: { uz: "Registon ko'chasi", ru: "ул. Регистан", en: "Registan street" }, lat: 39.6547, lng: 66.9758, hours: "08:00–22:00" },
  { id: "smk-univ", region: "samarkand", kind: "locker", name: { uz: "Universitet xiyoboni", ru: "Университетский бульвар", en: "University Boulevard" }, address: { uz: "Universitet xiyoboni", ru: "Университетский бульвар", en: "University Boulevard" }, lat: 39.6508, lng: 66.9597, hours: "24/7" },
  { id: "bxr-labi", region: "bukhara", kind: "kiosk", name: { uz: "Labi Hovuz", ru: "Ляби-Хауз", en: "Lyabi-Hauz" }, address: { uz: "Eski shahar", ru: "Старый город", en: "Old town" }, lat: 39.7746, lng: 64.4219, hours: "08:00–21:00" },
  { id: "frg-center", region: "fergana", kind: "locker", name: { uz: "Farg'ona markazi", ru: "Центр Ферганы", en: "Fergana center" }, address: { uz: "Mustaqillik ko'chasi", ru: "ул. Мустакиллик", en: "Mustakillik street" }, lat: 40.3864, lng: 71.7864, hours: "07:00–23:00" },
];

export const suppliers: Supplier[] = [
  { id: "shirin-uy", name: "Shirin Uy", regions: ["tashkent"], rating: 4.9, orders: 1240, cutoffHour: 20 },
  { id: "malika-bakes", name: "Malika Bakes", regions: ["tashkent", "samarkand"], rating: 4.8, orders: 860, cutoffHour: 18 },
  { id: "cookie-lab", name: "Cookie Lab", regions: ["tashkent", "fergana"], rating: 4.7, orders: 2100, cutoffHour: 22 },
  { id: "registon-sweets", name: "Registon Sweets", regions: ["samarkand", "bukhara"], rating: 4.9, orders: 530, cutoffHour: 19 },
  { id: "buxoro-halva", name: "Buxoro Halvo", regions: ["bukhara", "samarkand", "tashkent"], rating: 4.6, orders: 410, cutoffHour: 17 },
];

export const products: Product[] = [
  { id: "napoleon", photo: "1651484396889-5de94b4d2a8b", supplier: "shirin-uy", category: "cakes", name: { uz: "Napoleon torti", ru: "Торт Наполеон", en: "Napoleon cake" }, description: { uz: "Yupqa qatlamli xamir va vanilli krem. Oilaviy retsept.", ru: "Тонкие слои теста и ванильный крем. Семейный рецепт.", en: "Thin layers of pastry and vanilla cream. A family recipe." }, price: 185000, weight: "1.2 kg", preorder: true, emoji: "🎂", hue: 38 },
  { id: "medovik", photo: "1624000961428-eeece184988b", supplier: "malika-bakes", category: "cakes", name: { uz: "Medovik", ru: "Медовик", en: "Honey cake (Medovik)" }, description: { uz: "Asalli korjlar va smetanali krem.", ru: "Медовые коржи и сметанный крем.", en: "Honey sponge layers with sour cream frosting." }, price: 165000, weight: "1 kg", preorder: true, emoji: "🍯", hue: 30 },
  { id: "red-velvet", photo: "1779885580469-28385974ca80", supplier: "malika-bakes", category: "cakes", name: { uz: "Red Velvet", ru: "Красный бархат", en: "Red Velvet" }, description: { uz: "Qizil biskvit va krem-pishloq.", ru: "Красный бисквит и крем-сыр.", en: "Red sponge with cream cheese frosting." }, price: 210000, weight: "1.3 kg", preorder: true, emoji: "❤️", hue: 350 },
  { id: "tiramisu", photo: "1647784057692-7c7116f86c7d", supplier: "shirin-uy", category: "desserts", name: { uz: "Tiramisu (stakanda)", ru: "Тирамису (в стакане)", en: "Tiramisu (in a cup)" }, description: { uz: "Maskarpone, qahva va kakao.", ru: "Маскарпоне, кофе и какао.", en: "Mascarpone, coffee and cocoa." }, price: 38000, weight: "180 g", preorder: false, emoji: "☕", hue: 25 },
  { id: "cheesecake", photo: "1759303380841-55c09244fd2b", supplier: "malika-bakes", category: "desserts", name: { uz: "San-Sebastyan chizkeyki", ru: "Чизкейк Сан-Себастьян", en: "San Sebastian cheesecake" }, description: { uz: "Kuydirilgan ustki qism, kremli ichki.", ru: "Карамелизированный верх, кремовая середина.", en: "Caramelized top, creamy center." }, price: 42000, weight: "150 g", preorder: false, emoji: "🍰", hue: 45 },
  { id: "choco-cookie", photo: "1782227149180-2d321c5042ed", supplier: "cookie-lab", category: "cookies", name: { uz: "Shokoladli pechenye (6 dona)", ru: "Шоколадное печенье (6 шт)", en: "Chocolate chip cookies (6 pcs)" }, description: { uz: "Belgiya shokoladi bilan qo'lda pishirilgan.", ru: "Ручная выпечка с бельгийским шоколадом.", en: "Hand-baked with Belgian chocolate." }, price: 45000, weight: "6 × 60 g", preorder: false, emoji: "🍪", hue: 28 },
  { id: "oat-cookie", photo: "1631311253861-52eaf0337adb", supplier: "cookie-lab", category: "cookies", name: { uz: "Suli pechenyesi (6 dona)", ru: "Овсяное печенье (6 шт)", en: "Oatmeal cookies (6 pcs)" }, description: { uz: "Suli, mayiz va dolchin.", ru: "Овсянка, изюм и корица.", en: "Oats, raisins and cinnamon." }, price: 36000, weight: "6 × 55 g", preorder: false, emoji: "🌾", hue: 40 },
  { id: "macarons", photo: "1558024920-b41e1887dc32", supplier: "registon-sweets", category: "cookies", name: { uz: "Makaronlar (12 dona)", ru: "Макаруны (12 шт)", en: "Macarons (12 pcs)" }, description: { uz: "Bodom unidan, 6 xil ta'm.", ru: "Из миндальной муки, 6 вкусов.", en: "Made with almond flour, 6 flavors." }, price: 96000, weight: "12 × 15 g", preorder: false, emoji: "🌈", hue: 300 },
  { id: "pashmak", photo: "1767796778102-d1ef47db498c", supplier: "buxoro-halva", category: "national", name: { uz: "Pashmak", ru: "Пашмак", en: "Pashmak" }, description: { uz: "An'anaviy ipaksimon shirinlik.", ru: "Традиционная сладость, тонкая как шёлк.", en: "A traditional sweet, as fine as silk." }, price: 28000, weight: "300 g", preorder: false, emoji: "🥮", hue: 48 },
  { id: "halva", photo: "1777080841879-c1ab2be3eec6", supplier: "buxoro-halva", category: "national", name: { uz: "Buxoro holvasi", ru: "Бухарская халва", en: "Bukhara halva" }, description: { uz: "Kunjut va yong'oqli holva.", ru: "Халва с кунжутом и орехами.", en: "Halva with sesame and walnuts." }, price: 52000, weight: "500 g", preorder: false, emoji: "🌰", hue: 35 },
  { id: "honey-cake-smk", photo: "1647610872394-ad9740602c6e", supplier: "registon-sweets", category: "cakes", name: { uz: "Samarqand bayram torti", ru: "Самаркандский праздничный торт", en: "Samarkand celebration cake" }, description: { uz: "Yong'oq va karamelli to'rt qavatli tort.", ru: "Четырёхъярусный торт с орехами и карамелью.", en: "Four-tier cake with walnuts and caramel." }, price: 260000, weight: "2 kg", preorder: true, emoji: "🎉", hue: 15 },
  { id: "eclairs", photo: "1616534900667-d1e0ec646975", supplier: "cookie-lab", category: "desserts", name: { uz: "Ekler (4 dona)", ru: "Эклеры (4 шт)", en: "Éclairs (4 pcs)" }, description: { uz: "Vanil va shokolad kremi bilan.", ru: "С ванильным и шоколадным кремом.", en: "With vanilla and chocolate cream." }, price: 48000, weight: "4 × 70 g", preorder: false, emoji: "🥐", hue: 20 },
];

/** True while the sample catalog is on screen (bundled data, or the live catalog with its samples not hidden yet). */
export const catalogInfo = { samples: true };

export const supplierById = (id: string) => suppliers.find((s) => s.id === id)!; // callers guard against unknown ids
export const pointById = (id: string) => points.find((p) => p.id === id);
export const productById = (id: string) => products.find((p) => p.id === id);

/** Products that can reach a given pickup point (supplier serves that region). */
export function productsForPoint(pointId: string | null): Product[] {
  const point = pointId ? pointById(pointId) : undefined;
  if (!point) return products;
  return products.filter((p) => supplierById(p.supplier).regions.includes(point.region));
}

export function isAvailableAt(product: Product, pointId: string | null): boolean {
  const point = pointId ? pointById(pointId) : undefined;
  return !point || supplierById(product.supplier).regions.includes(point.region);
}

const inTashkent = (days = 0) => new Date(Date.now() + 5 * 3600_000 + days * 86400_000);
/** The date in Tashkent, `n` days from now: "2027-01-31". */
export const dayIn = (n: number) => inTashkent(n).toISOString().slice(0, 10);
/** In how many days these bakers can have a cake ready: tomorrow, or the day after once the last hour for orders has passed, and never on a
 *  day off. Same rule as the server (apps/api/src/pickup.ts and checkout.ts). */
export function bakeDays(bakers: (Supplier | undefined)[]) {
  const off = bakers.flatMap((s) => s?.daysOff ?? []);
  let n = bakers.some((s) => s && inTashkent().getUTCHours() >= s.cutoffHour) ? 2 : 1;
  while (n < 14 && off.includes(inTashkent(n).getUTCDay() || 7)) n++;
  return n;
}

export type Readiness = { key: "today" | "tomorrow" | "dayAfter" | "later"; time: string; day: string };

/** When the order can be picked up, based on stock vs pre-order and the baker's working days. */
export function readiness(product: Product): Readiness {
  if (!product.preorder) {
    // Ready-made items reach the locker ~3 h after ordering, within delivery hours (10:00–21:00).
    const h = Math.max(inTashkent().getUTCHours() + 3, 10);
    return h <= 21 ? { key: "today", time: `${String(h).padStart(2, "0")}:00`, day: dayIn(0) } : { key: "tomorrow", time: "10:00", day: dayIn(1) };
  }
  const n = bakeDays([supplierById(product.supplier)]);
  return { key: n === 1 ? "tomorrow" : n === 2 ? "dayAfter" : "later", time: "10:00", day: dayIn(n) };
}

/** Locale for dates in the chosen language (weekday and month names). */
export const dateLocale = (lang: Lang) => ({ uz: "uz-Latn", cy: "uz-Cyrl", ru: "ru-RU", en: "en-GB" })[lang];

const CURRENCY: Record<Lang, string> = { uz: "so'm", cy: "сўм", ru: "сум", en: "UZS" };
export const formatPrice = (n: number, lang: Lang = "uz") =>
  n.toLocaleString("ru-RU").replace(/\s/g, "\u00a0") + " " + CURRENCY[lang]; // a number never breaks over two lines

/** Demo photos are served by Unsplash's image CDN, resized on the fly. */
export const photoUrl = (id: string, w: number, h?: number) =>
  !id
    ? "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 3'><rect width='4' height='3' fill='%23f3ebe0'/></svg>"
    : /^https?:\/\//.test(id)
      ? id // a full link
      : id.startsWith("ph_")
        ? `${(process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "")}/photo/${id.slice(3)}` // uploaded by a partner
      : `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&q=50&w=${w}${h ? `&h=${h}` : ""}`;

/** Ids that have a pre-built page (/product/<id>/). Products added later by partners use /product/view/?id=. */
const STATIC_PRODUCT_IDS = new Set(products.map((p) => p.id));
export const staticProductIds = () => [...STATIC_PRODUCT_IDS];
export const supplierHref = (id: string) => `/supplier/?id=${encodeURIComponent(id)}`;
export const productHref = (id: string) => (STATIC_PRODUCT_IDS.has(id) ? `/product/${id}/` : `/product/view/?id=${encodeURIComponent(id)}`);
