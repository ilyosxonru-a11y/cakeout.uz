-- Low-stock alerts: each supplier sets when to be warned (per way of selling); a fridge row is
-- flagged once it's low (1) or sold out (2) so the supplier gets each alert only once per drop.
ALTER TABLE suppliers ADD COLUMN low_whole INTEGER NOT NULL DEFAULT 1;    -- warn at ≤ N whole items
ALTER TABLE suppliers ADD COLUMN low_portion INTEGER NOT NULL DEFAULT 3;  -- warn at ≤ N portions
ALTER TABLE suppliers ADD COLUMN low_kg_g INTEGER NOT NULL DEFAULT 500;   -- warn at ≤ N grams
ALTER TABLE point_stock ADD COLUMN low_notified INTEGER NOT NULL DEFAULT 0;
