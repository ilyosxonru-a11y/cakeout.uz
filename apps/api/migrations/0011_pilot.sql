-- Pilot setup: mark the sample fridges and suppliers so admins can hide the whole demo catalog
-- with one switch (settings.demo_catalog) and add real fridges from the admin page.
ALTER TABLE points ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0;
ALTER TABLE suppliers ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0;
UPDATE points SET is_demo = 1;                                   -- the 8 sample pickup points
UPDATE suppliers SET is_demo = 1 WHERE payout_method = 'demo';   -- the 5 sample bakeries
INSERT OR IGNORE INTO settings (key, value) VALUES ('demo_catalog', '1');
