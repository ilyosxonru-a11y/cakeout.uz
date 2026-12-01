-- Freshness: every fridge load has a "best before" time; expired items are hidden from sale
-- and the supplier is reminded to collect them.
ALTER TABLE products ADD COLUMN shelf_hours INTEGER NOT NULL DEFAULT 48;   -- default shelf life after loading
ALTER TABLE point_stock ADD COLUMN best_before TEXT;                        -- UTC 'YYYY-MM-DD HH:MM:SS'; NULL = no date
ALTER TABLE point_stock ADD COLUMN expiry_notified INTEGER NOT NULL DEFAULT 0; -- 1 = "expires soon" sent, 2 = "expired" sent

UPDATE products SET shelf_hours = CASE category WHEN 'cakes' THEN 72 WHEN 'desserts' THEN 48 WHEN 'cookies' THEN 240 WHEN 'national' THEN 480 ELSE 48 END;
UPDATE point_stock SET best_before = datetime('now', '+' || (SELECT shelf_hours FROM products p WHERE p.id = point_stock.product_id) || ' hours');
