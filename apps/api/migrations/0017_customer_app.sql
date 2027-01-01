-- Customer app (Telegram Mini App + Android): pickup day for cakes made to order, order ratings, sign-in from the app.
-- Only adds columns and one table: every existing order, rating and setting stays as it is.
ALTER TABLE orders ADD COLUMN pickup_date TEXT;   -- 'YYYY-MM-DD' (Tashkent); NULL = as soon as it's ready
ALTER TABLE orders ADD COLUMN rating INTEGER;     -- 1–5, given by the customer after pickup

-- "Sign in with Telegram" from the Android app: the app shows a number, the person picks the same number in the bot.
-- Codes are stored hashed, live 5 minutes and work once.
CREATE TABLE app_logins (
  code_hash   TEXT PRIMARY KEY,               -- in the bot link
  poll_hash   TEXT NOT NULL UNIQUE,           -- known only to the app that started the sign-in
  number      INTEGER NOT NULL,               -- 10–99, shown in the app
  tg_id       INTEGER,                        -- set once confirmed in the bot
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'refused')),
  expires_at  TEXT NOT NULL
);
