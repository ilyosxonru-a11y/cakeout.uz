-- Every new or changed product needs CakeOut's approval before it can be shown or ordered.

ALTER TABLE products ADD COLUMN review_status TEXT NOT NULL DEFAULT 'approved' CHECK (review_status IN ('pending', 'approved', 'rejected'));
ALTER TABLE products ADD COLUMN review_note TEXT;
ALTER TABLE products ADD COLUMN submitted_at TEXT;
ALTER TABLE products ADD COLUMN reviewed_at TEXT;
ALTER TABLE products ADD COLUMN photos TEXT NOT NULL DEFAULT '[]';   -- JSON array of photo refs; first = main
UPDATE products SET photos = json_array(photo) WHERE photo != '';
CREATE INDEX products_review ON products(review_status);

-- Uploaded product photos (resized on the phone before upload, ~100–400 KB each).
CREATE TABLE photos (
  id          TEXT PRIMARY KEY,
  supplier_id TEXT NOT NULL REFERENCES suppliers(id),
  mime        TEXT NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  bytes       INTEGER NOT NULL,
  data        BLOB NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX photos_supplier ON photos(supplier_id);
