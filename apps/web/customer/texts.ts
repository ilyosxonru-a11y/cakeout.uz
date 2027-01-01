// Every text in the customer app: Uzbek, Russian, English (Uzbek Cyrillic is made from Uzbek automatically).
// Admins can replace any of them in Admin → "App design" without a release.
import { COMMON, T } from "@/kit/texts";

export const TEXTS = {
  ...COMMON, // texts that the bakery app uses too: kit/texts.ts
  // Tabs
  home: T("Asosiy", "Главная", "Home"), catalog: T("Katalog", "Каталог", "Catalog"), cart: T("Savat", "Корзина", "Cart"), orders: T("Buyurtma", "Заказы", "Orders"), map: T("Xarita", "Карта", "Map"), profile: T("Profil", "Профиль", "Profile"),
  // Home
  inFridge: T("Muzlatkichda hozir", "Сейчас в холодильнике", "In the fridge now"), all: T("Hammasi", "Все", "See all"),
  fridgeEmpty: T("Bu muzlatkichda hozir hech narsa yo'q.", "Сейчас в этом холодильнике пусто.", "This fridge is empty right now."), otherFridge: T("Boshqa muzlatkich", "Другой холодильник", "Another fridge"),
  toOrder: T("Butun tort buyurtma qiling", "Закажите целый торт", "Order a whole cake"), toOrderSub: T("Siz uchun pishiriladi, ertagadan tayyor", "Испекут для вас, готово с завтрашнего дня", "Baked for you, ready from tomorrow"),
  sections: T("Nima xohlaysiz?", "Чего хочется?", "What are you craving?"),
  how: T("Qanday ishlaydi", "Как это работает", "How it works"),
  how1: T("Muzlatkichni tanlang", "Выберите холодильник", "Choose a fridge"), how1d: T("Uyingiz yoki ishingiz yonidagi CakeOut muzlatkichi.", "CakeOut рядом с домом или работой.", "A CakeOut fridge near home or work."),
  how2: T("Shirinlikni to'lang", "Оплатите сладкое", "Pay for your sweets"), how2d: T("Click, Payme yoki Uzum orqali.", "Через Click, Payme или Uzum.", "With Click, Payme or Uzum."),
  how3: T("QR bilan oling", "Заберите по QR", "Collect with a QR"), how3d: T("Kodni ko'rsating, eshik o'zi ochiladi.", "Покажите код, дверца откроется сама.", "Show the code and the door opens."),
  baker: T("Tort pishirasizmi?", "Печёте торты?", "Do you bake?"), bakerSub: T("CakeOut muzlatkichlarida soting. To'lov va mijozlar bizdan.", "Продавайте в холодильниках CakeOut. Оплата и покупатели на нас.", "Sell through CakeOut fridges. We bring the customers and take the payments."), bakerBtn: T("Hamkor bo'lish", "Стать партнёром", "Become a partner"),
  moreHere: T("Yana shu muzlatkichda", "Ещё в этом холодильнике", "More in this fridge"), showMore: T("Yana ko'rsatish", "Показать ещё", "Show more"),
  // Map
  takeHere: T("Shu yerdan olaman", "Забрать здесь", "Pick up here"), route: T("Yo'l ko'rsatish", "Маршрут", "Directions"), onMap: T("Xaritada ko'rish", "Показать на карте", "See on the map"),
  // Catalog
  search: T("Qidirish", "Поиск", "Search"), searchHint: T("Tort, pechenye, qandolatchi", "Торт, печенье, кондитер", "Cake, cookies, baker"),
  cAll: T("Hammasi", "Все", "All"), ready: T("Hozir tayyor", "Готово сейчас", "Ready now"), nothing: T("Hech narsa topilmadi. Boshqa nom yoki muzlatkichni sinab ko'ring.", "Ничего не найдено. Попробуйте другое название или холодильник.", "Nothing found. Try another name or fridge."),
  tomorrow: T("Ertaga tayyor", "Готов завтра", "Ready tomorrow"), dayAfter: T("Indinga tayyor", "Готов послезавтра", "Ready the day after tomorrow"), readyOn: T("{d} kuni tayyor", "Готов {d}", "Ready on {d}"), gone: T("Bu muzlatkichda yo'q", "Нет в этом холодильнике", "Not in this fridge"),
  // Product
  per100: T("100 g uchun", "за 100 г", "per 100 g"),
  inside: T("Tarkibi", "Состав", "Ingredients"), allergy: T("Allergenlar: {x}", "Аллергены: {x}", "Allergens: {x}"), add: T("Savatga", "В корзину", "Add"), added: T("Savatga qo'shildi", "Добавлено в корзину", "Added to your cart"), fav: T("Sevimli", "Избранное", "Favourite"), left: T("{n} ta qoldi", "осталось {n}", "{n} left"), chooseOther: T("Boshqa muzlatkichni tanlash", "Выбрать другой холодильник", "Choose another fridge"),
  gluten: T("gluten", "глютен", "gluten"), milk: T("sut", "молоко", "milk"), eggs: T("tuxum", "яйца", "eggs"), nuts: T("yong'oq", "орехи", "nuts"), sesame: T("kunjut", "кунжут", "sesame"),
  // Cart
  total: T("Jami", "Итого", "Total"), cartEmpty: T("Savat hozircha bo'sh", "Корзина пока пуста", "Your cart is empty"), openFridge: T("Muzlatkichni ochish", "Открыть холодильник", "Open the fridge"), where: T("Olib ketish joyi", "Где забрать", "Pickup fridge"), change: T("O'zgartirish", "Изменить", "Change"), choose: T("Tanlash", "Выбрать", "Choose"), when: T("Qachon", "Когда", "When"),
  nowText: T("Muzlatkichda bor. To'lovdan keyin ochish kodi shu yerda chiqadi.", "Есть в холодильнике. После оплаты код для дверцы появится здесь.", "It's in the fridge. Your door code appears here after you pay."), bakeText: T("Tort siz tanlagan kunga pishiriladi.", "Торт испекут к выбранному дню.", "Baked for the day you choose."),
  noDay: T("Yaqin kunlarda bo'sh kun yo'q. Sonini kamaytirib ko'ring.", "В ближайшие дни мест нет. Попробуйте уменьшить количество.", "No free day soon. Try ordering fewer."), dayFull: T("Bu kun hozirgina to'ldi. Boshqa kunni tanlang.", "Этот день только что заняли. Выберите другой.", "That day has just filled up. Please choose another."),
  bakerClosed: T("Qandolatchi hozir yangi buyurtma olmayapti", "Кондитер сейчас не принимает новые заказы", "This baker isn't taking new orders right now"),
  pay: T("To'lov", "Оплата", "Payment"), payBtn: T("To'lash", "Оплатить", "Pay"), payOff: T("To'lov hozircha ulanmagan", "Оплата пока не подключена", "Payment isn't available yet"), fixCart: T("Yo'q mahsulotlarni olib tashlang", "Уберите то, чего нет", "Remove what isn't available"), remove: T("Olib tashlash", "Убрать", "Remove"), onlyLeft: T("Faqat {n} qoldi", "Осталось только {n}", "Only {n} left"),
  // Orders
  s0: T("To'landi", "Оплачен", "Paid"), s1: T("Pishmoqda", "Готовится", "Baking"), s2: T("Tayyor", "Готов", "Ready"), s3: T("Olindi", "Получен", "Collected"),
  hWait: T("To'lov kutilmoqda", "Ждём оплату", "Waiting for payment"), hPaid: T("Buyurtma qabul qilindi", "Заказ принят", "Order received"), hReady: T("Buyurtmangiz tayyor", "Ваш заказ готов", "Your order is ready"), hPart: T("Bir qismi tayyor, olishingiz mumkin", "Часть готова, можно забрать", "Part of your order is ready to collect"), restLater: T("Qolgani tayyor bo'lganda xabar beramiz.", "Об остальном сообщим, когда будет готово.", "We'll let you know when the rest is ready."), hBake: T("Buyurtmangiz tayyorlanmoqda", "Ваш заказ готовится", "Your order is being made"), hExpired: T("Olish muddati tugagan", "Срок получения истёк", "The pickup time has passed"), hExpiredSub: T("Yordamga yozing, yangi kod beramiz.", "Напишите в поддержку, пришлём новый код.", "Write to support for a new code."),
  payBy: T("{t} gacha to'lang", "Оплатите до {t}", "Pay before {t}"), forDay: T("{d} kuniga", "на {d}", "for {d}"), openDoor: T("QR kodni ochish", "Открыть QR-код", "Show QR code"), cancel: T("Bekor qilish", "Отменить заказ", "Cancel order"), past: T("Oldingi buyurtmalar", "Прошлые заказы", "Past orders"), noOrders: T("Hali buyurtma yo'q", "Заказов пока нет", "No orders yet"), again: T("Yana olish", "Повторить", "Reorder"), cancelled: T("Bekor qilingan", "Отменён", "Cancelled"), refunded: T("Pul qaytarilgan", "Деньги возвращены", "Refunded"),
  // Pickup
  showQr: T("QR kodni o'quvchiga tuting", "Поднесите QR к считывателю", "Hold the QR up to the reader"), orCode: T("yoki kodni kiriting", "или введите код", "or type this code"), yourDoor: T("Sizning yacheykangiz: {c}", "Ваша ячейка: {c}", "Your compartment: {c}"), yourDoors: T("Sizning yacheykalaringiz:", "Ваши ячейки:", "Your compartments:"), opened: T("{c} ochildi", "Ячейка {c} открыта", "{c} is open"), openedMany: T("{c} ochildi", "Ячейки {c} открыты", "{c} are open"), doorOpen: T("Eshik ochildi", "Дверца открыта", "The door is open"), takeIt: T("Buyurtmani oling va eshikni yoping", "Заберите заказ и закройте дверцу", "Take your order and close the door"), takeAll: T("Hammasini oling va eshiklarni yoping", "Заберите всё и закройте дверцы", "Take everything and close the doors"), partDone: T("Bir qismini oldingiz", "Часть заказа получена", "You have collected part of it"), validTill: T("{t} gacha amal qiladi", "Действует до {t}", "Valid until {t}"),
  enjoy: T("Yoqimli ishtaha!", "Приятного аппетита!", "Enjoy!"), rate: T("Sizga yoqdimi?", "Вам понравилось?", "How was it?"), thanks: T("Rahmat! Bahoingizni qandolatchi ko'radi.", "Спасибо! Кондитер увидит вашу оценку.", "Thank you! The baker will see your rating."),
  // Profile and sign-in
  favs: T("Sevimlilar", "Избранное", "Favourites"), noFavs: T("Yoqqan shirinlikdagi yurakchani bosing.", "Нажмите на сердечко у любимого десерта.", "Tap the heart on anything you like."), chooseFridge: T("Muzlatkichni tanlang", "Выберите холодильник", "Choose a fridge"), count: T("{n} ta tayyor", "{n} готово", "{n} ready"),
  guest: T("Mehmon", "Гость", "Guest"), guestSub: T("Buyurtma berish uchun kiring", "Войдите, чтобы заказать", "Sign in to order"), tgUser: T("Telegram orqali kirilgan", "Вход через Telegram", "Signed in with Telegram"), myFridge: T("Mening muzlatkichim", "Мой холодильник", "My fridge"), support: T("Bizga yozing", "Написать нам", "Write to us"), partnerApp: T("Hamkor ilovasi", "Приложение партнёра", "Partner app"), admin: T("Boshqaruv", "Управление", "Admin"),
  // Messages
  stockGone: T("Kimdir sizdan oldin olib qo'ydi. Savatni tekshiring.", "Кто-то успел раньше. Проверьте корзину.", "Someone got there first. Check your cart."),
  // Test payments and test builds only
  testPay: T("Sinov to'lovi", "Тестовая оплата", "Test payment"), testPaySub: T("Haqiqiy pul yechilmaydi.", "Настоящие деньги не списываются.", "No real money is taken."), testLogin: T("Sinov mijozi sifatida kirish", "Войти как тестовый покупатель", "Sign in as a test customer"), testLoginSub: T("Bu sinov ilovasi. Haqiqiy ilovada shu yerda Telegram orqali kiriladi.", "Это тестовое приложение. В настоящем здесь будет вход через Telegram.", "This is the test app. The real one signs you in with Telegram here."), testOpen: T("Sinov: eshikni ochish", "Тест: открыть дверцу", "Test: open the door"), testClose: T("Sinov: eshikni yopish", "Тест: закрыть дверцу", "Test: close the door"),
};
export type TextKey = keyof typeof TEXTS;
