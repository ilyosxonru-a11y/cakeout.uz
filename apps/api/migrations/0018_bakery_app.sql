-- Bakery app (Telegram Mini App + Android): bakers put cakes behind the fridge doors themselves, one item per door.
-- Only adds: every order, booking, stock number and door that exists stays as it is and keeps working the old way.

-- One row per item behind a door. An item for sale has no order; once it is bought, or baked for an order, it carries
-- that order's number. Finished rows stay as history (what was loaded, sold, thrown away).
CREATE TABLE door_items (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  point_id        TEXT NOT NULL REFERENCES points(id),
  compartment_id  TEXT NOT NULL REFERENCES compartments(id),
  supplier_id     TEXT NOT NULL REFERENCES suppliers(id),
  product_id      TEXT NOT NULL REFERENCES products(id),
  variant         TEXT NOT NULL CHECK (variant IN ('whole', 'portion', 'kg')),
  qty             INTEGER NOT NULL CHECK (qty > 0),        -- pieces; grams for kg
  best_before     TEXT,                                    -- UTC; after it the item is no longer sold
  status          TEXT NOT NULL CHECK (status IN (
                    'loading',    -- the baker's door is open
                    'for_sale',   -- behind a closed door, anyone can buy it
                    'held',       -- belongs to an order, waits for the customer
                    'opened',     -- the customer's code opened the door
                    'take_out',   -- not for sale any more, the bakery must take it out
                    'removing',   -- the baker's door is open to take it out
                    'collected', 'removed', 'cancelled')), -- finished
  order_id        TEXT,                                    -- no foreign key: an item is held a moment before its order is saved
  baked_for_order INTEGER NOT NULL DEFAULT 0,              -- 1 = made for this order, 0 = was put in for sale
  loaded_by       TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  loaded_at       TEXT,
  held_at         TEXT,
  opened_at       TEXT,
  done_at         TEXT,
  expiry_notified INTEGER NOT NULL DEFAULT 0,              -- 1 = "3 hours left" sent, 2 = "expired" sent
  close_alerted   INTEGER NOT NULL DEFAULT 0,              -- "door still open" sent
  uncollected_alerted INTEGER NOT NULL DEFAULT 0
);
-- A door holds one item at a time.
CREATE UNIQUE INDEX door_items_door ON door_items(compartment_id) WHERE status IN ('loading', 'for_sale', 'held', 'opened', 'take_out', 'removing');
CREATE INDEX door_items_sale ON door_items(point_id, product_id, variant, status);
CREATE INDEX door_items_order ON door_items(order_id);
CREATE INDEX door_items_supplier ON door_items(supplier_id, status);
CREATE INDEX door_items_status ON door_items(status);

-- How much a bakery takes on.
ALTER TABLE products ADD COLUMN daily_limit INTEGER;                       -- whole cakes baked to order per day; NULL = no limit
ALTER TABLE suppliers ADD COLUMN closed INTEGER NOT NULL DEFAULT 0;        -- 1 = takes no new orders for now
ALTER TABLE suppliers ADD COLUMN days_off TEXT NOT NULL DEFAULT '[]';      -- JSON array of weekdays, 1 = Monday … 7 = Sunday

ALTER TABLE orders ADD COLUMN due_date TEXT;                               -- Tashkent day by which everything must be in the fridge (10:00)
UPDATE orders SET due_date = pickup_date WHERE pickup_date IS NOT NULL;
CREATE INDEX orders_due ON orders(due_date) WHERE due_date IS NOT NULL;
ALTER TABLE order_items ADD COLUMN from_door INTEGER NOT NULL DEFAULT 0;   -- 1 = was already behind a door when it was bought
CREATE INDEX orders_open ON orders(point_id) WHERE status IN ('paid', 'preparing', 'ready');

-- "Nobody accepted this order" warnings: 0 = none yet, 1 = bakery reminded, 2 = CakeOut told. Orders from before this step never warn.
ALTER TABLE order_suborders ADD COLUMN wait_alert INTEGER NOT NULL DEFAULT 0;
ALTER TABLE order_suborders ADD COLUMN wait_alert_at TEXT;
UPDATE order_suborders SET wait_alert = 2;

-- The code on a fridge's sticker: a baker scans or types it to prove they stand in front of that fridge. Never in the public catalog.
ALTER TABLE points ADD COLUMN load_code TEXT;
UPDATE points SET load_code = printf('%06d', abs(random()) % 1000000);
