// Texts that both apps use: Uzbek, Russian, English (Uzbek Cyrillic is made from Uzbek automatically).
export const T = (uz: string, ru: string, en: string) => ({ uz, ru, en });

export const COMMON = {
  // Everywhere
  back: T("Orqaga", "Назад", "Back"),
  close: T("Yopish", "Закрыть", "Close"),
  loading: T("Yuklanmoqda", "Загрузка", "Loading"),
  offline: T("Internet yo'q yoki server javob bermayapti.", "Нет интернета или сервер не отвечает.", "No internet, or the server isn't answering."),
  error: T("Xatolik yuz berdi. Qayta urinib ko'ring.", "Что-то пошло не так. Попробуйте ещё раз.", "Something went wrong. Please try again."),
  retry: T("Qayta urinish", "Попробовать ещё раз", "Try again"),
  toHome: T("Bosh sahifaga", "На главную", "Back to home"),
  lang: T("Til", "Язык", "Language"),
  help: T("Yordam", "Помощь", "Help"),
  signOut: T("Chiqish", "Выйти", "Sign out"),
  // Ways a product is sold
  whole: T("Butun", "Целиком", "Whole"),
  portion: T("Porsiya", "Порция", "Slice"),
  kg: T("Vaznga", "На вес", "By weight"),
  // Signing in with Telegram
  signIn: T("Telegram orqali kirish", "Войти через Telegram", "Sign in with Telegram"),
  loginHow: T("Telegram ochiladi. Botda «Start» ni bosing, keyin shu raqamni tanlang:", "Откроется Telegram. Нажмите «Старт» в боте и выберите это число:", "Telegram will open. Press Start in the bot, then choose this number:"),
  openTg: T("Telegramni ochish", "Открыть Telegram", "Open Telegram"),
  loginWait: T("Tasdiqlashingizni kutyapmiz…", "Ждём подтверждения…", "Waiting for you to confirm…"),
  loginFail: T("Kirish tasdiqlanmadi.", "Вход не подтверждён.", "The sign-in wasn't confirmed."),
};
