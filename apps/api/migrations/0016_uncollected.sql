-- Orders left in a fridge after their pickup code expired: alert staff once so they can call the customer,
-- re-issue a code or take the items out and refund.
ALTER TABLE locker_assignments ADD COLUMN uncollected_alerted INTEGER NOT NULL DEFAULT 0;
