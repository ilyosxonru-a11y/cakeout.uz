-- Refunds: admins refund a whole order or some of its lines. Each refund adds negative ledger rows
-- (so balances stay right even when a supplier was already paid out), can put unpicked items back
-- in the fridge, and tells the customer and suppliers.

CREATE TABLE refunds (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id    TEXT NOT NULL REFERENCES orders(id),
  amount      INTEGER NOT NULL CHECK (amount > 0),   -- UZS
  reason      TEXT NOT NULL,
  lines       TEXT NOT NULL,                         -- JSON [{productId, variant, qty, amount}]
  method      TEXT NOT NULL CHECK (method IN ('demo', 'manual')), -- demo: nothing to send back; manual: returned in the payment provider's cabinet
  restocked   INTEGER NOT NULL DEFAULT 0,
  created_by  INTEGER NOT NULL,                      -- admin tg id
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX refunds_order ON refunds(order_id);

ALTER TABLE orders ADD COLUMN refunded_amount INTEGER NOT NULL DEFAULT 0;
ALTER TABLE order_items ADD COLUMN refunded_qty INTEGER NOT NULL DEFAULT 0;

-- Ledger rows now carry the refund they belong to (0 = the sale itself).
CREATE TABLE order_splits_new (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id     TEXT NOT NULL REFERENCES orders(id),
  supplier_id  TEXT NOT NULL REFERENCES suppliers(id),
  party_type   TEXT NOT NULL CHECK (party_type IN ('platform', 'point_owner', 'supplier')),
  party_id     TEXT NOT NULL,
  amount       INTEGER NOT NULL,                         -- UZS; negative for refunds
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid_out', 'cancelled')),
  paid_out_at  TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  refund_id    INTEGER NOT NULL DEFAULT 0,
  UNIQUE (order_id, supplier_id, party_type, refund_id)
);
INSERT INTO order_splits_new (id, order_id, supplier_id, party_type, party_id, amount, status, paid_out_at, created_at)
  SELECT id, order_id, supplier_id, party_type, party_id, amount, status, paid_out_at, created_at FROM order_splits;
DROP TABLE order_splits;
ALTER TABLE order_splits_new RENAME TO order_splits;
CREATE INDEX order_splits_party ON order_splits(party_type, party_id, status);
