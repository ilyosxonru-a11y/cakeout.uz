-- Payment split: platform fee + pickup-point (refrigerator) owner fee + supplier remainder.
-- Fees are basis points (100 = 1%) so percentages like 1.25% stay exact.

CREATE TABLE settings (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO settings (key, value) VALUES ('fee_platform_bp', '100'), ('fee_point_owner_bp', '100');

-- Where a supplier's money goes. JSON shape depends on method:
--   bank:          {"holder", "account" (20 digits), "mfo" (5 digits), "inn" (9 or 14 digits)}
--   click / payme: {"holder", "phone" (+998XXXXXXXXX)}   wallet linked to that phone
--   demo:          sample suppliers only
ALTER TABLE suppliers ADD COLUMN payout_method TEXT CHECK (payout_method IN ('bank', 'click', 'payme', 'demo'));
ALTER TABLE suppliers ADD COLUMN payout_details TEXT;
ALTER TABLE suppliers ADD COLUMN payout_updated_at TEXT;
UPDATE suppliers SET payout_method = 'demo', payout_details = '{}' WHERE owner_tg_id IS NULL;

-- Owner of the refrigerator / kiosk at a pickup point, and where their share goes (same JSON shapes).
ALTER TABLE points ADD COLUMN owner_name TEXT;
ALTER TABLE points ADD COLUMN owner_tg_id INTEGER;
ALTER TABLE points ADD COLUMN owner_payout_method TEXT CHECK (owner_payout_method IN ('bank', 'click', 'payme'));
ALTER TABLE points ADD COLUMN owner_payout_details TEXT;

-- Fee rates frozen on each order at payment time; later changes never touch past orders.
ALTER TABLE orders ADD COLUMN fee_platform_bp INTEGER;
ALTER TABLE orders ADD COLUMN fee_point_owner_bp INTEGER;

-- Ledger: one row per party per supplier-part of a paid order.
CREATE TABLE order_splits (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id     TEXT NOT NULL REFERENCES orders(id),
  supplier_id  TEXT NOT NULL REFERENCES suppliers(id),   -- which supplier's part this row comes from
  party_type   TEXT NOT NULL CHECK (party_type IN ('platform', 'point_owner', 'supplier')),
  party_id     TEXT NOT NULL,                            -- 'cakeout' | point id | supplier id
  amount       INTEGER NOT NULL,                         -- UZS
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid_out', 'cancelled')),
  paid_out_at  TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (order_id, supplier_id, party_type)
);
CREATE INDEX order_splits_party ON order_splits(party_type, party_id, status);
