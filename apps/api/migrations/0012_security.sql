-- Security hardening before real lockers:
--  · rate limits (fixed windows, counted in the database)
--  · pickup credentials: QR token + 6-digit PIN per order, stored only as keyed hashes, single-use, time-limited
--  · door readers: one key per device, stored as a hash, bound to one fridge
--  · idempotency keys so a double tap can't create two orders
CREATE TABLE rate_limits (
  key          TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,          -- unix seconds, start of the current window
  count        INTEGER NOT NULL
);

CREATE TABLE pickup_credentials (
  order_id        TEXT PRIMARY KEY REFERENCES orders(id),
  point_id        TEXT NOT NULL REFERENCES points(id),
  version         INTEGER NOT NULL DEFAULT 1,     -- bumped on re-issue; old codes stop working
  qr_hash         TEXT NOT NULL,
  pin_hash        TEXT NOT NULL,
  issued_at       TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at      TEXT NOT NULL,
  used_at         TEXT,                           -- set once the door opened for it (single use)
  failed_attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX pickup_credentials_pin ON pickup_credentials(point_id, pin_hash);

CREATE TABLE locker_devices (
  id           TEXT PRIMARY KEY,                  -- shown to the installer, sent as x-device-id
  point_id     TEXT NOT NULL REFERENCES points(id),
  name         TEXT NOT NULL,
  key_hash     TEXT NOT NULL,
  active       INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT
);

CREATE TABLE idempotency_keys (
  user_tg_id INTEGER NOT NULL,
  key        TEXT NOT NULL,
  order_id   TEXT,                                -- NULL while the order is being created
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_tg_id, key)
);
