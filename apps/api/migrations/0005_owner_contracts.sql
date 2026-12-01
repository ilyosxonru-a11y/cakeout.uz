-- Refrigerator owner contracts: monthly rent OR a percentage of sales at that point.

ALTER TABLE points ADD COLUMN contract_type TEXT NOT NULL DEFAULT 'percent' CHECK (contract_type IN ('percent', 'rent'));
ALTER TABLE points ADD COLUMN contract_fee_bp INTEGER;        -- percent contracts; NULL = global fee_point_owner_bp
ALTER TABLE points ADD COLUMN rent_monthly INTEGER;           -- rent contracts, UZS per month
ALTER TABLE points ADD COLUMN contract_start TEXT;            -- YYYY-MM-DD; rent accrues from this month
ALTER TABLE points ADD COLUMN owner_invite TEXT;              -- one-time code for the owner's invite link
CREATE UNIQUE INDEX points_owner_invite ON points(owner_invite) WHERE owner_invite IS NOT NULL;

-- One row per rent month (created automatically, idempotent).
CREATE TABLE rent_payments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  point_id    TEXT NOT NULL REFERENCES points(id),
  month       TEXT NOT NULL,                                  -- YYYY-MM
  amount      INTEGER NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid_out')),
  paid_out_at TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (point_id, month)
);
