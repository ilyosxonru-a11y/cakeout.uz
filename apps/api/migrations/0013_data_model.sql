-- Data model gaps from the audit. Additive only: existing tables keep their rows.
-- Money stays in whole UZS (so'm); the currency is now explicit wherever money is stored.

ALTER TABLE orders  ADD COLUMN currency TEXT NOT NULL DEFAULT 'UZS';
ALTER TABLE refunds ADD COLUMN currency TEXT NOT NULL DEFAULT 'UZS';

-- One suborder per supplier per order: that supplier's part, its status and timestamps.
CREATE TABLE order_suborders (
  order_id        TEXT NOT NULL REFERENCES orders(id),
  supplier_id     TEXT NOT NULL REFERENCES suppliers(id),
  status          TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'accepted', 'ready', 'handed_over', 'rejected')),
  subtotal        INTEGER NOT NULL,
  refunded_amount INTEGER NOT NULL DEFAULT 0,
  currency        TEXT NOT NULL DEFAULT 'UZS',
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  accepted_at     TEXT,
  ready_at        TEXT,
  rejected_at     TEXT,
  updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (order_id, supplier_id)
);
CREATE INDEX order_suborders_supplier ON order_suborders(supplier_id, status);
INSERT INTO order_suborders (order_id, supplier_id, status, subtotal, refunded_amount)
  SELECT order_id, supplier_id, MAX(supplier_status), SUM(price * qty), SUM(price * refunded_qty) FROM order_items GROUP BY order_id, supplier_id;

-- Payments (one per successful charge) and every event a provider sends us (deduplicated).
CREATE TABLE payments (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id        TEXT NOT NULL REFERENCES orders(id),
  provider        TEXT NOT NULL,                  -- demo | telegram_click | telegram_payme | telegram_uzum | (later) click | payme | uzum
  provider_ref    TEXT NOT NULL,                  -- provider's transaction / charge id
  amount          INTEGER NOT NULL,
  currency        TEXT NOT NULL DEFAULT 'UZS',
  status          TEXT NOT NULL CHECK (status IN ('succeeded', 'partially_refunded', 'refunded')),
  refunded_amount INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (provider, provider_ref)
);
CREATE INDEX payments_order ON payments(order_id);
CREATE TABLE payment_events (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id          TEXT,
  payment_id        INTEGER REFERENCES payments(id),
  provider          TEXT NOT NULL,
  type              TEXT NOT NULL,                -- precheckout_ok | precheckout_declined | succeeded | duplicate | refund
  provider_event_id TEXT UNIQUE,                  -- dedupe key; NULL for events that may repeat
  amount            INTEGER,
  payload           TEXT,                         -- JSON, no card data (providers never send it to us)
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX payment_events_order ON payment_events(order_id);
-- Orders already paid before this table existed (demo payments) get their payment row.
INSERT INTO payments (order_id, provider, provider_ref, amount, status, refunded_amount, created_at)
  SELECT id, CASE WHEN demo_paid = 1 THEN 'demo' ELSE 'telegram_' || pay_method END, COALESCE(tg_charge_id, 'legacy_' || id), total,
         CASE WHEN refunded_amount >= total THEN 'refunded' WHEN refunded_amount > 0 THEN 'partially_refunded' ELSE 'succeeded' END, refunded_amount, COALESCE(paid_at, created_at)
  FROM orders WHERE paid_at IS NOT NULL;

-- Who did what: admin, partner and owner changes, door openings, payments.
CREATE TABLE audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_type TEXT NOT NULL,                       -- user | device | system | telegram
  actor_id   TEXT,
  action     TEXT NOT NULL,                       -- e.g. "POST /admin/orders/:id/refund", "door.open"
  entity     TEXT,
  entity_id  TEXT,
  status     INTEGER,                             -- HTTP status for API actions
  details    TEXT,                                -- JSON, sensitive fields masked
  ip         TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX audit_log_entity ON audit_log(entity, entity_id);
CREATE INDEX audit_log_created ON audit_log(created_at);

-- Extra roles next to users.role (customer / provider / admin). SUPER_ADMIN = ids in the ADMIN_TG_IDS secret.
CREATE TABLE user_roles (
  tg_id       INTEGER NOT NULL REFERENCES users(tg_id),
  role        TEXT NOT NULL CHECK (role IN ('supplier_staff', 'locker_operator', 'courier')),
  supplier_id TEXT REFERENCES suppliers(id),      -- supplier_staff: which supplier
  point_id    TEXT REFERENCES points(id),         -- locker_operator / courier: one fridge, or NULL = all
  granted_by  INTEGER,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (tg_id, role, supplier_id, point_id)
);
CREATE TABLE staff_invites (
  code        TEXT PRIMARY KEY,
  supplier_id TEXT NOT NULL REFERENCES suppliers(id),
  created_by  INTEGER NOT NULL,
  expires_at  TEXT NOT NULL,
  used_by     INTEGER,
  used_at     TEXT
);

-- Supplier verification documents (licence, sanitary certificate …). Files are private: never served publicly.
CREATE TABLE supplier_documents (
  id          TEXT PRIMARY KEY,
  supplier_id TEXT NOT NULL REFERENCES suppliers(id),
  kind        TEXT NOT NULL CHECK (kind IN ('license', 'sanitary', 'certificate', 'id', 'other')),
  mime        TEXT NOT NULL,
  bytes       INTEGER NOT NULL,
  data        BLOB NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  note        TEXT,
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_at TEXT
);
CREATE INDEX supplier_documents_supplier ON supplier_documents(supplier_id, status);
