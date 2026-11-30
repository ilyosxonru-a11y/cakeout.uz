// Demo data. In Phase 1 this comes from the backend API.

export type Lang = "uz" | "ru";
export type L10n = Record<Lang, string>;

export type Region = { id: string; name: L10n };
export type Category = { id: string; name: L10n; emoji: string };

export type PickupPoint = {
  id: string;
  region: string;
  kind: "locker" | "kiosk";
  name: L10n;
  address: L10n;
  lat: number;
  lng: number;
  hours: string;
};

export type Supplier = {
  id: string;
  name: string;
  regions: string[];
  rating: number;
  orders: number;
  cutoffHour: number; // pre-orders placed before this hour are ready next morning
};

export type Product = {
  id: string;
  supplier: string;
  category: string;
  name: L10n;
  description: L10n;
  price: number; // UZS
  weight: string;
  preorder: boolean; // true = made to order, false = ready stock
  emoji: string;
  hue: number; // card colour
};

export const regions: Region[] = [
  { id: "tashkent", name: { uz: "Toshkent", ru: "Ташкент" } },
  { id: "samarkand", name: { uz: "Samarqand", ru: "Самарканд" } },
  { id: "bukhara", name: { uz: "Buxoro", ru: "Бухара" } },
  { id: "fergana", name: { uz: "Farg'ona", ru: "Фергана" } },
];

export const categories: Category[] = [
  { id: "cakes", name: { uz: "Tortlar", ru: "Торты" }, emoji: "🎂" },
  { id: "desserts", name: { uz: "Desertlar", ru: "Десерты" }, emoji: "🍰" },
  { id: "cookies", name: { uz: "Pechenyelar", ru: "Печенье" }, emoji: "🍪" },
  { id: "national", name: { uz: "Milliy shirinliklar", ru: "Национальные сладости" }, emoji: "🥮" },
];

export const points: PickupPoint[] = [
  { id: "tsh-chilonzor", region: "tashkent", kind: "locker", name: { uz: "Chilonzor metro", ru: "Метро Чиланзар" }, address: { uz: "Chilonzor tumani, metro chiqishi", ru: "Чиланзарский р-н, выход метро" }, lat: 41.2756, lng: 69.2034, hours: "07:00–23:00" },
  { id: "tsh-yunusobod", region: "tashkent", kind: "locker", name: { uz: "Yunusobod, Mega Planet", ru: "Юнусабад, Mega Planet" }, address: { uz: "Amir Temur ko'chasi", ru: "ул. Амира Темура" }, lat: 41.3672, lng: 69.2869, hours: "09:00–22:00" },
  { id: "tsh-amir", region: "tashkent", kind: "kiosk", name: { uz: "Amir Temur xiyoboni", ru: "Сквер Амира Темура" }, address: { uz: "Markaz, xiyobon yonida", ru: "Центр, рядом со сквером" }, lat: 41.3111, lng: 69.2797, hours: "08:00–22:00" },
  { id: "tsh-sergeli", region: "tashkent", kind: "locker", name: { uz: "Sergeli bozori", ru: "Сергелийский базар" }, address: { uz: "Sergeli tumani", ru: "Сергелийский р-н" }, lat: 41.2266, lng: 69.2189, hours: "24/7" },
  { id: "smk-registan", region: "samarkand", kind: "kiosk", name: { uz: "Registon", ru: "Регистан" }, address: { uz: "Registon ko'chasi", ru: "ул. Регистан" }, lat: 39.6547, lng: 66.9758, hours: "08:00–22:00" },
  { id: "smk-univ", region: "samarkand", kind: "locker", name: { uz: "Universitet xiyoboni", ru: "Университетский бульвар" }, address: { uz: "Universitet xiyoboni", ru: "Университетский бульвар" }, lat: 39.6508, lng: 66.9597, hours: "24/7" },
  { id: "bxr-labi", region: "bukhara", kind: "kiosk", name: { uz: "Labi Hovuz", ru: "Ляби-Хауз" }, address: { uz: "Eski shahar", ru: "Старый город" }, lat: 39.7746, lng: 64.4219, hours: "08:00–21:00" },
  { id: "frg-center", region: "fergana", kind: "locker", name: { uz: "Farg'ona markazi", ru: "Центр Ферганы" }, address: { uz: "Mustaqillik ko'chasi", ru: "ул. Мустакиллик" }, lat: 40.3864, lng: 71.7864, hours: "07:00–23:00" },
];

export const suppliers: Supplier[] = [
  { id: "shirin-uy", name: "Shirin Uy", regions: ["tashkent"], rating: 4.9, orders: 1240, cutoffHour: 20 },
  { id: "malika-bakes", name: "Malika Bakes", regions: ["tashkent", "samarkand"], rating: 4.8, orders: 860, cutoffHour: 18 },
  { id: "cookie-lab", name: "Cookie Lab", regions: ["tashkent", "fergana"], rating: 4.7, orders: 2100, cutoffHour: 22 },
  { id: "registon-sweets", name: "Registon Sweets", regions: ["samarkand", "bukhara"], rating: 4.9, orders: 530, cutoffHour: 19 },
  { id: "buxoro-halva", name: "Buxoro Halvo", regions: ["bukhara", "samarkand", "tashkent"], rating: 4.6, orders: 410, cutoffHour: 17 },
];

export const products: Product[] = [
  { id: "napoleon", supplier: "shirin-uy", category: "cakes", name: { uz: "Napoleon torti", ru: "Торт Наполеон" }, description: { uz: "Yupqa qatlamli xamir va vanilli krem. Oilaviy retsept.", ru: "Тонкие слои теста и ванильный крем. Семейный рецепт." }, price: 185000, weight: "1.2 kg", preorder: true, emoji: "🎂", hue: 38 },
  { id: "medovik", supplier: "malika-bakes", category: "cakes", name: { uz: "Medovik", ru: "Медовик" }, description: { uz: "Asalli korjlar va smetanali krem.", ru: "Медовые коржи и сметанный крем." }, price: 165000, weight: "1 kg", preorder: true, emoji: "🍯", hue: 30 },
  { id: "red-velvet", supplier: "malika-bakes", category: "cakes", name: { uz: "Red Velvet", ru: "Красный бархат" }, description: { uz: "Qizil biskvit va krem-pishloq.", ru: "Красный бисквит и крем-сыр." }, price: 210000, weight: "1.3 kg", preorder: true, emoji: "❤️", hue: 350 },
  { id: "tiramisu", supplier: "shirin-uy", category: "desserts", name: { uz: "Tiramisu (stakanda)", ru: "Тирамису (в стакане)" }, description: { uz: "Maskarpone, qahva va kakao.", ru: "Маскарпоне, кофе и какао." }, price: 38000, weight: "180 g", preorder: false, emoji: "☕", hue: 25 },
  { id: "cheesecake", supplier: "malika-bakes", category: "desserts", name: { uz: "San-Sebastyan chizkeyki", ru: "Чизкейк Сан-Себастьян" }, description: { uz: "Kuydirilgan ustki qism, kremli ichki.", ru: "Карамелизированный верх, кремовая середина." }, price: 42000, weight: "150 g", preorder: false, emoji: "🍰", hue: 45 },
  { id: "choco-cookie", supplier: "cookie-lab", category: "cookies", name: { uz: "Shokoladli pechenye (6 dona)", ru: "Шоколадное печенье (6 шт)" }, description: { uz: "Belgiya shokoladi bilan qo'lda pishirilgan.", ru: "Ручная выпечка с бельгийским шоколадом." }, price: 45000, weight: "6 × 60 g", preorder: false, emoji: "🍪", hue: 28 },
  { id: "oat-cookie", supplier: "cookie-lab", category: "cookies", name: { uz: "Suli pechenyesi (6 dona)", ru: "Овсяное печенье (6 шт)" }, description: { uz: "Suli, mayiz va dolchin.", ru: "Овсянка, изюм и корица." }, price: 36000, weight: "6 × 55 g", preorder: false, emoji: "🌾", hue: 40 },
  { id: "macarons", supplier: "registon-sweets", category: "cookies", name: { uz: "Makaronlar (12 dona)", ru: "Макаруны (12 шт)" }, description: { uz: "Bodom unidan, 6 xil ta'm.", ru: "Из миндальной муки, 6 вкусов." }, price: 96000, weight: "12 × 15 g", preorder: false, emoji: "🌈", hue: 300 },
  { id: "pashmak", supplier: "buxoro-halva", category: "national", name: { uz: "Pashmak", ru: "Пашмак" }, description: { uz: "An'anaviy ipaksimon shirinlik.", ru: "Традиционная сладость, тонкая как шёлк." }, price: 28000, weight: "300 g", preorder: false, emoji: "🥮", hue: 48 },
  { id: "halva", supplier: "buxoro-halva", category: "national", name: { uz: "Buxoro holvasi", ru: "Бухарская халва" }, description: { uz: "Kunjut va yong'oqli holva.", ru: "Халва с кунжутом и орехами." }, price: 52000, weight: "500 g", preorder: false, emoji: "🌰", hue: 35 },
  { id: "honey-cake-smk", supplier: "registon-sweets", category: "cakes", name: { uz: "Samarqand bayram torti", ru: "Самаркандский праздничный торт" }, description: { uz: "Yong'oq va karamelli to'rt qavatli tort.", ru: "Четырёхъярусный торт с орехами и карамелью." }, price: 260000, weight: "2 kg", preorder: true, emoji: "🎉", hue: 15 },
  { id: "eclairs", supplier: "cookie-lab", category: "desserts", name: { uz: "Ekler (4 dona)", ru: "Эклеры (4 шт)" }, description: { uz: "Vanil va shokolad kremi bilan.", ru: "С ванильным и шоколадным кремом." }, price: 48000, weight: "4 × 70 g", preorder: false, emoji: "🥐", hue: 20 },
];

export const supplierById = (id: string) => suppliers.find((s) => s.id === id)!;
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

export type Readiness = { key: "today" | "tomorrow" | "dayAfter"; time: string };

/** When the order can be picked up, based on stock vs pre-order and the supplier's cut-off. */
export function readiness(product: Product, now = new Date()): Readiness {
  if (!product.preorder) {
    const h = Math.min(now.getHours() + 3, 22);
    return now.getHours() < 19 ? { key: "today", time: `${String(h).padStart(2, "0")}:00` } : { key: "tomorrow", time: "10:00" };
  }
  const cutoff = supplierById(product.supplier).cutoffHour;
  return now.getHours() < cutoff ? { key: "tomorrow", time: "10:00" } : { key: "dayAfter", time: "10:00" };
}

export const formatPrice = (n: number, lang: Lang = "uz") =>
  n.toLocaleString("ru-RU").replace(/\s/g, " ") + (lang === "ru" ? " сум" : " so'm");
