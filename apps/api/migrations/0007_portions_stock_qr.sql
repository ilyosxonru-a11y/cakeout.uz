-- Sale options (whole / pre-cut portions / by weight), refrigerator stock, order variants, pickup.

ALTER TABLE products ADD COLUMN sell_whole INTEGER NOT NULL DEFAULT 1;
ALTER TABLE products ADD COLUMN sell_portion INTEGER NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN portion_price INTEGER;          -- UZS per pre-cut portion
ALTER TABLE products ADD COLUMN sell_kg INTEGER NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN kg_price INTEGER;               -- UZS per kg (sold in 100 g steps)

-- What is physically in each refrigerator. qty: whole = pieces, portion = pieces, kg = grams.
CREATE TABLE point_stock (
  point_id   TEXT NOT NULL REFERENCES points(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  variant    TEXT NOT NULL CHECK (variant IN ('whole', 'portion', 'kg')),
  qty        INTEGER NOT NULL DEFAULT 0 CHECK (qty >= 0),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (point_id, product_id, variant)
);

-- Order lines get a variant (one product can be bought whole AND as portions in one order).
-- For 'kg' a unit is 100 g: qty = number of 100 g units, price = UZS per 100 g.
CREATE TABLE order_items_new (
  order_id        TEXT NOT NULL REFERENCES orders(id),
  product_id      TEXT NOT NULL REFERENCES products(id),
  variant         TEXT NOT NULL DEFAULT 'whole' CHECK (variant IN ('whole', 'portion', 'kg')),
  supplier_id     TEXT NOT NULL REFERENCES suppliers(id),
  qty             INTEGER NOT NULL CHECK (qty > 0),
  price           INTEGER NOT NULL,
  unit_weight_g   INTEGER,
  name            TEXT NOT NULL,
  supplier_status TEXT NOT NULL DEFAULT 'new' CHECK (supplier_status IN ('new', 'accepted', 'ready', 'handed_over', 'rejected')),
  reserved        INTEGER NOT NULL DEFAULT 0,     -- 1 = taken from point_stock (released if the order is cancelled)
  PRIMARY KEY (order_id, product_id, variant)
);
INSERT INTO order_items_new (order_id, product_id, variant, supplier_id, qty, price, name, supplier_status)
  SELECT order_id, product_id, 'whole', supplier_id, qty, price, name, supplier_status FROM order_items;
DROP TABLE order_items;
ALTER TABLE order_items_new RENAME TO order_items;
CREATE INDEX order_items_supplier ON order_items(supplier_id);

ALTER TABLE orders ADD COLUMN picked_up_at TEXT;
ALTER TABLE orders ADD COLUMN demo_paid INTEGER NOT NULL DEFAULT 0;

-- Demo catalog: realistic sale options.
UPDATE products SET sell_portion = 1, portion_price = CAST(ROUND(price * 1.15 / json_extract(composition, '$.portions') / 1000.0) * 1000 AS INTEGER)
  WHERE category IN ('cakes') AND composition IS NOT NULL;
UPDATE products SET sell_kg = 1, kg_price = CAST(ROUND(price * 1000.0 / json_extract(composition, '$.weightG') / 1000.0) * 1000 AS INTEGER)
  WHERE id IN ('choco-cookie', 'oat-cookie', 'halva', 'pashmak');

-- Demo stock in every refrigerator for the suppliers that deliver to its region.
INSERT INTO point_stock (point_id, product_id, variant, qty)
  SELECT pt.id, p.id, 'whole', 2 + (abs(random()) % 3)
  FROM points pt JOIN products p JOIN suppliers s ON s.id = p.supplier_id
  WHERE EXISTS (SELECT 1 FROM json_each(s.regions) WHERE value = pt.region_id) AND p.preorder = 0;
INSERT INTO point_stock (point_id, product_id, variant, qty)
  SELECT pt.id, p.id, 'portion', 6 + (abs(random()) % 7)
  FROM points pt JOIN products p JOIN suppliers s ON s.id = p.supplier_id
  WHERE EXISTS (SELECT 1 FROM json_each(s.regions) WHERE value = pt.region_id) AND p.sell_portion = 1;
INSERT INTO point_stock (point_id, product_id, variant, qty)
  SELECT pt.id, p.id, 'kg', 3000
  FROM points pt JOIN products p JOIN suppliers s ON s.id = p.supplier_id
  WHERE EXISTS (SELECT 1 FROM json_each(s.regions) WHERE value = pt.region_id) AND p.sell_kg = 1;
