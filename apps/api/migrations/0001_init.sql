-- CakeOut core schema (Cloudflare D1 / SQLite).
-- Localized text is stored as JSON: {"uz": "...", "ru": "...", "en": "..."} (Uzbek Cyrillic is derived on the site).

CREATE TABLE users (
  tg_id        INTEGER PRIMARY KEY,           -- Telegram user id
  first_name   TEXT NOT NULL,
  last_name    TEXT,
  username     TEXT,
  photo_url    TEXT,
  phone        TEXT,
  lang         TEXT NOT NULL DEFAULT 'uz',
  role         TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'provider', 'admin')),
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE regions (
  id    TEXT PRIMARY KEY,
  name  TEXT NOT NULL                          -- JSON L10n
);

CREATE TABLE points (
  id        TEXT PRIMARY KEY,
  region_id TEXT NOT NULL REFERENCES regions(id),
  kind      TEXT NOT NULL CHECK (kind IN ('locker', 'kiosk')),
  name      TEXT NOT NULL,                     -- JSON L10n
  address   TEXT NOT NULL,                     -- JSON L10n
  lat       REAL NOT NULL,
  lng       REAL NOT NULL,
  hours     TEXT NOT NULL,
  active    INTEGER NOT NULL DEFAULT 1
);

-- A supplier (bakery / home baker). owner_tg_id is the provider's Telegram account.
CREATE TABLE suppliers (
  id           TEXT PRIMARY KEY,
  owner_tg_id  INTEGER REFERENCES users(tg_id),
  name         TEXT NOT NULL,
  phone        TEXT,
  about        TEXT,
  regions      TEXT NOT NULL DEFAULT '[]',     -- JSON array of region ids it delivers to
  cutoff_hour  INTEGER NOT NULL DEFAULT 20,    -- pre-orders before this hour are ready next morning
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'paused')),
  rating       REAL NOT NULL DEFAULT 0,
  orders_count INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX suppliers_owner ON suppliers(owner_tg_id);

CREATE TABLE products (
  id           TEXT PRIMARY KEY,
  supplier_id  TEXT NOT NULL REFERENCES suppliers(id),
  category     TEXT NOT NULL,
  name         TEXT NOT NULL,                  -- JSON L10n
  description  TEXT NOT NULL DEFAULT '{}',     -- JSON L10n
  price        INTEGER NOT NULL CHECK (price > 0),   -- UZS
  weight       TEXT NOT NULL DEFAULT '',
  preorder     INTEGER NOT NULL DEFAULT 0,
  photo        TEXT NOT NULL DEFAULT '',       -- photo id or URL
  composition  TEXT,                           -- JSON: ingredients, allergens, per100g, weightG, portions
  stock        INTEGER,                        -- NULL = unlimited / made to order
  active       INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX products_supplier ON products(supplier_id);

-- One customer order to one pickup point. Items may come from several suppliers.
CREATE TABLE orders (
  id           TEXT PRIMARY KEY,               -- short random id, also used in the bot deep link
  user_tg_id   INTEGER NOT NULL REFERENCES users(tg_id),
  point_id     TEXT NOT NULL REFERENCES points(id),
  status       TEXT NOT NULL DEFAULT 'awaiting_payment'
               CHECK (status IN ('awaiting_payment', 'paid', 'preparing', 'ready', 'picked_up', 'cancelled', 'refunded')),
  pay_method   TEXT NOT NULL CHECK (pay_method IN ('click', 'payme', 'uzum')),
  total        INTEGER NOT NULL,               -- UZS
  pickup_code  TEXT NOT NULL,                  -- 6 digits, shown to the customer once ready
  cell         TEXT,                           -- locker cell, set when loaded
  phone        TEXT,
  tg_charge_id TEXT,                           -- Telegram payment charge id
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at      TEXT,
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX orders_user ON orders(user_tg_id);

-- Per-supplier part of an order: each supplier sees and confirms only its own lines.
CREATE TABLE order_items (
  order_id     TEXT NOT NULL REFERENCES orders(id),
  product_id   TEXT NOT NULL REFERENCES products(id),
  supplier_id  TEXT NOT NULL REFERENCES suppliers(id),
  qty          INTEGER NOT NULL CHECK (qty > 0),
  price        INTEGER NOT NULL,               -- unit price at order time
  name         TEXT NOT NULL,                  -- JSON L10n snapshot
  supplier_status TEXT NOT NULL DEFAULT 'new' CHECK (supplier_status IN ('new', 'accepted', 'ready', 'handed_over', 'rejected')),
  PRIMARY KEY (order_id, product_id)
);
CREATE INDEX order_items_supplier ON order_items(supplier_id);

CREATE TABLE reviews (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id  TEXT NOT NULL REFERENCES products(id),
  user_tg_id  INTEGER NOT NULL REFERENCES users(tg_id),
  order_id    TEXT REFERENCES orders(id),     -- only buyers can review
  rating      INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  text        TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (product_id, user_tg_id)
);
