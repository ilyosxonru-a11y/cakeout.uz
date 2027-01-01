// The TEST site's extra sample catalog: prints SQL that adds what is missing and fills the fridges (run by deploy-staging.mjs).
// It never changes a product or baker that is already there, so edits made on the test site survive every deploy.
// Never run against production. Photos: Unsplash (free licence), each checked by eye to show what the name says.
import { RESTOCK_SQL } from "../src/restock.ts";

const ALL = ["tashkent", "samarkand", "bukhara", "fergana"];
const BAKERS = [["test-tort-studio", "Tort Studio", 20], ["test-berry-bakery", "Berry Bakery", 21]];
const I = { // ingredient sets: uz, ru, en, allergens
  sponge: ["Bug'doy uni, tuxum, shakar, sariyog', qaymoq, vanil", "Пшеничная мука, яйца, сахар, сливочное масло, сливки, ваниль", "Wheat flour, eggs, sugar, butter, cream, vanilla", ["gluten", "milk", "eggs"]],
  berry: ["Bug'doy uni, tuxum, shakar, qaymoq, yangi rezavorlar", "Пшеничная мука, яйца, сахар, сливки, свежие ягоды", "Wheat flour, eggs, sugar, cream, fresh berries", ["gluten", "milk", "eggs"]],
  choco: ["Bug'doy uni, qora shokolad, kakao, tuxum, sariyog', qaymoq, shakar", "Пшеничная мука, тёмный шоколад, какао, яйца, сливочное масло, сливки, сахар", "Wheat flour, dark chocolate, cocoa, eggs, butter, cream, sugar", ["gluten", "milk", "eggs"]],
  cheese: ["Krem-pishloq, qaymoq, tuxum, shakar, pechenye, rezavorlar", "Крем-сыр, сливки, яйца, сахар, печенье, ягоды", "Cream cheese, cream, eggs, sugar, biscuit, berries", ["gluten", "milk", "eggs"]],
  nut: ["Bug'doy uni, sabzi, yong'oq, tuxum, shakar, krem-pishloq, dolchin", "Пшеничная мука, морковь, грецкий орех, яйца, сахар, крем-сыр, корица", "Wheat flour, carrot, walnuts, eggs, sugar, cream cheese, cinnamon", ["gluten", "milk", "eggs", "nuts"]],
  lemon: ["Bug'doy uni, limon, tuxum, sariyog', shakar", "Пшеничная мука, лимон, яйца, сливочное масло, сахар", "Wheat flour, lemon, eggs, butter, sugar", ["gluten", "milk", "eggs"]],
  baklava: ["Yupqa xamir, pista, sariyog', shakar, asal", "Тонкое тесто, фисташки, сливочное масло, сахар, мёд", "Filo pastry, pistachios, butter, sugar, honey", ["gluten", "milk", "nuts"]],
};
// id, baker, category, [uz, ru, en], [uz, ru, en] description, price, grams, slices (0 = not sliced), ingredients, photos
const P = [
  ["chocolate-cake", 0, "cakes", ["Shokoladli tort", "Шоколадный торт", "Chocolate cake"], ["Nam shokoladli biskvit va quyuq ganash.", "Влажный шоколадный бисквит и густой ганаш.", "Moist chocolate sponge with thick ganache."], 195000, 1300, 12, "choco", ["1607257882338-70f7dd2ae344", "1700448293876-07dca826c161"]],
  ["black-forest", 0, "cakes", ["Olchali shokoladli tort", "Шварцвальд с вишней", "Black Forest cherry cake"], ["Shokoladli biskvit, olcha va yengil qaymoq.", "Шоколадный бисквит, вишня и лёгкие сливки.", "Chocolate sponge, cherries and light cream."], 230000, 1500, 12, "choco", ["1606890737304-57a1ca8a5b62", "1620492129802-2955e00f161e"]],
  ["chocolate-mousse", 0, "cakes", ["Shokoladli muss tort", "Шоколадный муссовый торт", "Chocolate mousse cake"], ["Havodor muss, ustida shokolad sirlari.", "Воздушный мусс под шоколадной глазурью.", "Airy mousse under a chocolate glaze."], 240000, 1400, 12, "choco", ["1602351447937-745cb720612f"]],
  ["strawberry-cake", 1, "cakes", ["Qulupnayli tort", "Клубничный торт", "Strawberry cream cake"], ["Yumshoq biskvit, qaymoq va yangi qulupnay.", "Нежный бисквит, сливки и свежая клубника.", "Soft sponge, whipped cream and fresh strawberries."], 205000, 1200, 10, "berry", ["1602663491496-73f07481dbea", "1627308595171-d1b5d67129c4"]],
  ["fraisier", 1, "cakes", ["Frezye qulupnay torti", "Клубничный Фрезье", "Strawberry Fraisier"], ["Vanilli krem va butun qulupnaylar.", "Ванильный крем и целые ягоды клубники.", "Vanilla cream with whole strawberries."], 250000, 1300, 10, "berry", ["1611293388250-580b08c4a145"]],
  ["raspberry-cake", 1, "cakes", ["Malinali tort", "Малиновый торт", "Raspberry cake"], ["Qaymoqli krem va yangi malina.", "Сливочный крем и свежая малина.", "Cream layers with fresh raspberries."], 225000, 1200, 10, "berry", ["1565958011703-44f9829ba187"]],
  ["blueberry-cake", 1, "cakes", ["Chernikali tort", "Черничный торт", "Blueberry cake"], ["Chernikali krem, ichida rezavorli qatlam.", "Черничный крем и ягодная прослойка.", "Blueberry cream with a berry layer inside."], 235000, 1300, 12, "berry", ["1653469742883-c47111ae3bc4", "1778447964490-8e52582f081c"]],
  ["carrot-cake", 0, "cakes", ["Sabzili tort", "Морковный торт", "Carrot cake"], ["Yong'oq, dolchin va krem-pishloq.", "Грецкий орех, корица и крем-сыр.", "Walnuts, cinnamon and cream cheese."], 175000, 1200, 10, "nut", ["1676300186098-9b5ae9916e3c", "1602095459485-3dc39c9b79f2"]],
  ["vanilla-drip", 0, "cakes", ["Shokolad sirli vanilli tort", "Ванильный торт с шоколадом", "Vanilla cake with chocolate drip"], ["Vanilli biskvit, ustida issiq shokolad.", "Ванильный бисквит под тёмным шоколадом.", "Vanilla sponge under dark chocolate."], 215000, 1400, 12, "sponge", ["1588195538326-c5b1e9f80a1b"]],
  ["birthday-pink", 1, "cakes", ["Tug'ilgan kun torti, pushti", "Торт на день рождения, розовый", "Pink birthday cake"], ["Rangli sepma va olchali bayram torti.", "Праздничный торт с посыпкой и вишней.", "Party cake with sprinkles and cherries."], 290000, 1800, 14, "sponge", ["1558301211-0d8c8ddee6ec"]],
  ["birthday-choco", 0, "cakes", ["Tug'ilgan kun torti, shokoladli", "Торт на день рождения, шоколадный", "Chocolate birthday cake"], ["Krem atirgullar va tabrik yozuvi bilan.", "С кремовыми розами и поздравлением.", "With cream roses and a birthday greeting."], 280000, 1800, 14, "choco", ["1606983340126-99ab4feaa64a"]],
  ["berry-cheesecake", 1, "desserts", ["Rezavorli chizkeyk", "Ягодный чизкейк", "Berry cheesecake"], ["Yumshoq chizkeyk, ustida rezavorli jele.", "Нежный чизкейк под ягодным желе.", "Smooth cheesecake under berry jelly."], 39000, 150, 0, "cheese", ["1676300185983-d5f242babe34"]],
  ["blueberry-cheesecake", 1, "desserts", ["Chernikali chizkeyk", "Черничный чизкейк", "Blueberry cheesecake"], ["Yangi chernika bilan klassik chizkeyk.", "Классический чизкейк со свежей черникой.", "Classic cheesecake with fresh blueberries."], 41000, 150, 0, "cheese", ["1702925614886-50ad13c88d3f"]],
  ["berry-tart", 1, "desserts", ["Rezavorli tart", "Ягодная тарталетка", "Berry tart"], ["Qarsildoq xamir, krem va rezavorlar.", "Хрустящее тесто, крем и ягоды.", "Crisp pastry, cream and berries."], 34000, 130, 0, "berry", ["1778448699282-ec9834cb5812"]],
  ["strawberry-millefeuille", 1, "desserts", ["Qulupnayli milfey", "Клубничный мильфей", "Strawberry mille-feuille"], ["Qatlama xamir, vanilli krem, qulupnay.", "Слоёное тесто, ванильный крем, клубника.", "Puff pastry, vanilla cream, strawberries."], 37000, 160, 0, "berry", ["1593424718424-cf4d83f3def1"]],
  ["berry-mousse", 1, "desserts", ["Qulupnayli muss", "Клубничный мусс", "Strawberry mousse"], ["Pushti sir ostida yengil muss.", "Лёгкий мусс под розовой глазурью.", "Light mousse under pink glaze."], 36000, 120, 0, "berry", ["1530648672449-81f6c723e2f1"]],
  ["tiramisu-slice", 0, "desserts", ["Tiramisu bo'lagi", "Кусочек тирамису", "Tiramisu slice"], ["Qahva, maskarpone va kakao.", "Кофе, маскарпоне и какао.", "Coffee, mascarpone and cocoa."], 36000, 150, 0, "cheese", ["1639744211487-b27e3551b07c"]],
  ["brownie", 0, "desserts", ["Shokoladli brauni", "Шоколадный брауни", "Chocolate brownie"], ["Ichi yumshoq, usti qarsildoq. 3 dona.", "Мягкий внутри, с корочкой. 3 штуки.", "Soft inside, crisp on top. 3 pieces."], 33000, 210, 0, "choco", ["1605190557072-1fe6a230ee65"]],
  ["lemon-bars", 1, "desserts", ["Limonli kvadratlar", "Лимонные пирожные", "Lemon bars"], ["Nordon limon kremi, shakar kukuni.", "Кисло-сладкий лимонный крем и сахарная пудра.", "Tangy lemon curd with powdered sugar."], 29000, 180, 0, "lemon", ["1628878639854-cdd283c9149b"]],
  ["lemon-loaf", 1, "desserts", ["Limonli keks", "Лимонный кекс", "Lemon loaf"], ["Shakarli sir bilan limonli keks.", "Лимонный кекс с сахарной глазурью.", "Lemon loaf with sugar icing."], 48000, 450, 0, "lemon", ["1534353875273-b5887cc1abf5"]],
  ["cupcake-cherry", 1, "desserts", ["Olchali kapkeyk", "Капкейк с вишней", "Cherry cupcake"], ["Vanilli kapkeyk, pushti krem va olcha.", "Ванильный капкейк, розовый крем и вишня.", "Vanilla cupcake, pink cream and a cherry."], 18000, 90, 0, "sponge", ["1599785209796-786432b228bc"]],
  ["cupcake-velvet", 1, "desserts", ["Red Velvet kapkeyki", "Капкейк «Красный бархат»", "Red Velvet cupcake"], ["Qizil biskvit va krem-pishloq.", "Красный бисквит и крем-сыр.", "Red sponge with cream cheese."], 21000, 95, 0, "sponge", ["1614707267537-b85aaf00c4b7"]],
  ["cupcake-hazelnut", 0, "desserts", ["Yong'oqli shokoladli kapkeyk", "Шоколадный капкейк с фундуком", "Hazelnut chocolate cupcake"], ["Shokoladli krem va qovurilgan yong'oq.", "Шоколадный крем и жареный фундук.", "Chocolate cream and roasted hazelnuts."], 23000, 100, 0, "nut", ["1603532648955-039310d9ed75"]],
  ["blueberry-muffin", 1, "desserts", ["Chernikali maffin", "Черничный маффин", "Blueberry muffin"], ["Har kuni ertalab pishiriladi.", "Выпекается каждое утро.", "Baked every morning."], 16000, 110, 0, "berry", ["1601390387542-22acd08d6029"]],
  ["baklava", 0, "national", ["Pistali pahlava", "Пахлава с фисташкой", "Pistachio baklava"], ["Yupqa xamir, pista va asal. 4 dona.", "Тонкое тесто, фисташки и мёд. 4 штуки.", "Thin pastry, pistachios and honey. 4 pieces."], 44000, 200, 0, "baklava", ["1617806501553-d3a6a3a7b227"]],
];
const q = (v) => (v === null ? "NULL" : typeof v === "number" ? v : `'${(typeof v === "string" ? v : JSON.stringify(v)).replaceAll("'", "''")}'`);
const L = ([uz, ru, en]) => ({ uz, ru, en });

console.log(BAKERS.map(([id, name, hour]) => `INSERT INTO suppliers (id, name, regions, cutoff_hour, status, payout_method, is_demo) VALUES (${[id, name, ALL, hour, "approved", "demo", 1].map(q).join(", ")}) ON CONFLICT(id) DO NOTHING;`).join("\n"));
const COLS = ["id", "supplier_id", "category", "name", "description", "price", "weight", "preorder", "photo", "photos", "composition", "sell_whole", "sell_portion", "portion_price", "shelf_hours", "review_status"];
console.log(P.map(([id, b, cat, name, about, price, g, slices, mix, photos]) => {
  const [uz, ru, en, allergens] = I[mix];
  const row = [id, BAKERS[b][0], cat, L(name), L(about), price, g >= 1000 ? `${g / 1000} kg` : `${g} g`, slices ? 1 : 0, photos[0], photos,
    { ingredients: { uz, ru, en }, allergens, weightG: g, portions: slices || 1 }, 1, slices ? 1 : 0, slices ? Math.round((price * 1.15) / slices / 1000) * 1000 : null, 72, "approved"];
  return `INSERT INTO products (${COLS.join(", ")}) VALUES (${row.map(q).join(", ")}) ON CONFLICT(id) DO NOTHING;`;
}).join("\n"));
// The sample "Pashmak" has a photo of lokum: on the test site it is called what it shows (only while it has its first name).
console.log(`UPDATE products SET name = ${q(L(["Rohat-lukum", "Рахат-лукум", "Turkish delight"]))}, description = ${q(L(["Atirgul ta'mli yumshoq shirinlik.", "Мягкая сладость со вкусом розы.", "Soft sweets with a hint of rose."]))} WHERE id = 'pashmak' AND json_extract(name, '$.en') LIKE 'Pashmak%';`);
console.log(`${RESTOCK_SQL};`);
