-- Refrigerator capacity and supplier bookings (reserve cells at a pickup point for a day, ahead of time).

ALTER TABLE points ADD COLUMN cells INTEGER NOT NULL DEFAULT 12;
UPDATE points SET cells = CASE kind WHEN 'locker' THEN 24 ELSE 12 END;

CREATE TABLE bookings (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  supplier_id  TEXT NOT NULL REFERENCES suppliers(id),
  point_id     TEXT NOT NULL REFERENCES points(id),
  day          TEXT NOT NULL,                 -- YYYY-MM-DD (Tashkent date)
  cells        INTEGER NOT NULL CHECK (cells BETWEEN 1 AND 50),
  note         TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'cancelled')),
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  cancelled_at TEXT
);
CREATE INDEX bookings_point_day ON bookings(point_id, day, status);
CREATE INDEX bookings_supplier ON bookings(supplier_id, day);
