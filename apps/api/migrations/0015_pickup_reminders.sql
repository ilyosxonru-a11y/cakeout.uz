-- Pickup reminder: one Telegram message when an uncollected order's code is about to expire.
ALTER TABLE pickup_credentials ADD COLUMN reminded INTEGER NOT NULL DEFAULT 0;
