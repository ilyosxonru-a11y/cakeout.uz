# Database (Cloudflare D1 / SQLite)

Migrations: `apps/api/migrations/0001…0018` (applied in order; never edited once live). Money: whole UZS (so'm),
`currency = 'UZS'` where money is stored. Times: UTC `YYYY-MM-DD HH:MM:SS`.

| Area | Tables | Notes |
|---|---|---|
| People & access | `users`, `user_roles`, `staff_invites` | roles: ADR-006 |
| Catalog | `regions`, `points`, `suppliers`, `products`, `photos` | `is_demo` marks the sample catalog; product approval in `products.review_status` |
| Supplier verification | `supplier_documents` | private files (BLOB), owner + admins only |
| Fridges | `point_stock` (variant, qty, best_before, alert flags), `bookings`, `locker_devices`, `compartments`, `locker_commands` | qty: pieces; grams for `kg`; `points.load_code` = the code on the fridge's sticker, never public |
| Loading by bakers | `door_items` (one item behind one door, from `loading` to `collected`) | for sale = no order; finished rows stay as history; one live item per door (unique index) |
| What a bakery takes on | `products.daily_limit`, `suppliers.closed`, `suppliers.days_off`, `suppliers.cutoff_hour`, `orders.due_date` | NULL = no limit; days 1 = Monday … 7 = Sunday |
| Orders | `orders`, `order_suborders` (one per supplier), `order_items` (variant, refunded_qty, reserved) | stock reserved on order, released after 30 min unpaid |
| Pickup | `pickup_credentials` | QR + PIN as keyed hashes, single-use, 72 h expiry |
| Money | `payments`, `payment_events`, `order_splits` (ledger; refunds as negative rows with `refund_id`), `refunds`, `rent_payments`, `settings` (fees) | fees in basis points, frozen per order |
| Operations | `audit_log`, `rate_limits`, `idempotency_keys` | |

Atomicity: D1 has no interactive transactions — multi-row writes use `DB.batch()` (atomic) and stock uses
conditional updates (`… WHERE qty >= ?`) with explicit rollback on failure.
