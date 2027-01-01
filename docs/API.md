# API reference

Generated from `apps/api/src/index.ts` by `scripts/gen-api-docs.mjs` — don't edit by hand. 123 routes.

- Base address: production `https://cakeout-api.cakeout-api.workers.dev`, staging `https://cakeout-api-staging.cakeout-api.workers.dev`.
- JSON in and out. Signed-in calls send `Authorization: Bearer <session>` (from `/auth/telegram` or `/auth/webapp`).
- Errors: `{ "error": "<code>" }` with 400 (bad input), 401 (not signed in), 403 (not allowed), 404, 409 (conflict), 429 (too many tries), 500.
- Money is whole UZS. `kg` items are sold in steps of 100 g (`qty: 3` = 300 g); fridge stock for `kg` is in grams.
- Times are UTC `YYYY-MM-DD HH:MM:SS`; report periods (`from`, `to`) are Tashkent dates.
- `POST /orders` accepts an `Idempotency-Key` header: repeating the call returns the first order.

## /health

| Method | Path | Who |
|---|---|---|
| GET | `/health` | public |
| GET | `/health/deep` | public |

## /catalog

| Method | Path | Who |
|---|---|---|
| GET | `/catalog` | public |

## /auth

| Method | Path | Who |
|---|---|---|
| POST | `/auth/telegram` | public |
| POST | `/auth/webapp` | public |
| POST | `/auth/dev` | local / staging only |
| POST | `/auth/app/start` | public |
| POST | `/auth/app/poll` | public |
| POST | `/auth/guest` | public |

## /app

| Method | Path | Who |
|---|---|---|
| GET | `/app/config` | public |

## /admin

| Method | Path | Who |
|---|---|---|
| GET | `/admin/app-config` | admin |
| PUT | `/admin/app-config` | admin |
| POST | `/admin/app-config/undo` | admin |
| GET | `/admin/refunds` | admin |
| GET | `/admin/orders/:id` | admin |
| POST | `/admin/orders/:id/refund` | admin |
| POST | `/admin/freshness/check` | admin |
| GET | `/admin/low-stock` | admin |
| GET | `/admin/roles` | admin |
| POST | `/admin/roles` | admin |
| DELETE | `/admin/roles` | admin |
| GET | `/admin/documents` | admin |
| POST | `/admin/documents/:id/:action (approve / reject)` | admin |
| GET | `/admin/metrics` | admin |
| GET | `/admin/finance` | admin |
| GET | `/admin/orders` | admin |
| GET | `/admin/customers` | admin |
| GET | `/admin/audit` | admin |
| GET | `/admin/payments` | admin |
| POST | `/admin/lockers/compartments/:id/open` | admin |
| POST | `/admin/lockers/watch` | admin |
| PUT | `/admin/points/:id/temperature` | admin |
| GET | `/admin/lockers/devices` | admin |
| POST | `/admin/lockers/devices` | admin |
| DELETE | `/admin/lockers/devices/:id` | admin |
| POST | `/admin/orders/:id/pickup/reissue` | admin |
| POST | `/admin/orders/watch` | admin |
| GET | `/admin/suppliers` | admin |
| POST | `/admin/suppliers/:id/:action (approve / reject / pause)` | admin |
| GET | `/admin/settings` | admin |
| PUT | `/admin/settings` | admin |
| GET | `/admin/points` | admin |
| GET | `/admin/pilot` | admin |
| PUT | `/admin/pilot` | admin |
| POST | `/admin/points` | admin |
| PATCH | `/admin/points/:id` | admin |
| POST | `/admin/points/:id/load-code` | admin |
| POST | `/admin/regions` | admin |
| PUT | `/admin/points/:id/owner` | admin |
| PUT | `/admin/points/:id/contract` | admin |
| POST | `/admin/points/:id/invite` | admin |
| GET | `/admin/report` | admin |
| GET | `/admin/products` | admin |
| POST | `/admin/products/:id/:action (approve / reject)` | admin |
| PUT | `/admin/points/:id/capacity` | admin |
| GET | `/admin/bookings` | admin |
| GET | `/admin/balances` | admin |
| POST | `/admin/payouts/mark-paid` | admin |
| POST | `/admin/setup-webhook` | admin |

## /me

| Method | Path | Who |
|---|---|---|
| PUT | `/me` | signed in |
| GET | `/me` | signed in |

## /orders

| Method | Path | Who |
|---|---|---|
| POST | `/orders` | signed in |
| POST | `/orders/:id/cancel` | signed in |
| POST | `/orders/:id/demo-pay` | signed in |
| POST | `/orders/:id/demo-door` | signed in |
| POST | `/orders/:id/rating` | signed in |
| POST | `/orders/:id/demo-fail` | signed in |
| GET | `/orders` | signed in |

## /payments

| Method | Path | Who |
|---|---|---|
| GET | `/payments/methods` | public |

## /pickup-days

| Method | Path | Who |
|---|---|---|
| GET | `/pickup-days` | public |

## /stock

| Method | Path | Who |
|---|---|---|
| GET | `/stock` | public |

## /provider

| Method | Path | Who |
|---|---|---|
| GET | `/provider/stock` | supplier owner or staff |
| PUT | `/provider/stock` | supplier owner or staff |
| GET | `/provider/low-stock` | supplier owner or staff |
| PUT | `/provider/low-stock` | supplier owner |
| POST | `/provider/staff/invites` | supplier owner |
| GET | `/provider/staff` | supplier owner |
| DELETE | `/provider/staff/:tgId` | supplier owner |
| POST | `/provider/documents` | supplier owner |
| GET | `/provider/documents` | supplier owner |
| POST | `/provider/apply` | signed in |
| GET | `/provider/overview` | supplier owner or staff |
| GET | `/provider/availability` | supplier owner or staff |
| GET | `/provider/bookings` | supplier owner or staff |
| POST | `/provider/bookings` | supplier owner or staff |
| DELETE | `/provider/bookings/:id` | supplier owner or staff |
| GET | `/provider/monthly` | supplier owner |
| PUT | `/provider/payout` | supplier owner |
| GET | `/provider/earnings` | supplier owner |
| GET | `/provider/products` | supplier owner or staff |
| POST | `/provider/photos` | supplier owner |
| POST | `/provider/products` | supplier owner |
| PATCH | `/provider/products/:id` | supplier owner |
| GET | `/provider/suborders` | supplier owner or staff |
| GET | `/provider/orders` | supplier owner or staff |
| PATCH | `/provider/orders/:id` | supplier owner or staff |
| GET | `/provider/home` | supplier owner or staff |
| GET | `/provider/fridges/:id` | supplier owner or staff |
| POST | `/provider/fridges/:id/check` | supplier owner or staff |
| POST | `/provider/fridges/:id/open` | supplier owner or staff |
| POST | `/provider/items/:id/closed` | supplier owner or staff |
| POST | `/provider/items/:id/cancel` | supplier owner or staff |
| POST | `/provider/items/:id/take-out` | supplier owner or staff |
| PATCH | `/provider/settings` | supplier owner or staff |
| POST | `/provider/test-bakery` | signed in |
| POST | `/provider/play` | supplier owner or staff |
| GET | `/provider/sales` | supplier owner |

## /locker

| Method | Path | Who |
|---|---|---|
| POST | `/locker/scan` | door reader key, operator or admin |
| POST | `/locker/events` | door reader key, operator or admin |
| GET | `/locker/commands` | door reader key, operator or admin |
| POST | `/locker/commands/:id/ack` | door reader key, operator or admin |

## /staff

| Method | Path | Who |
|---|---|---|
| POST | `/staff/claim` | signed in |

## /documents

| Method | Path | Who |
|---|---|---|
| GET | `/documents/:id/file` | signed in |

## /operator

| Method | Path | Who |
|---|---|---|
| GET | `/operator/points/:id` | locker operator (own fridges) or admin |
| POST | `/operator/load` | locker operator (own fridges) or admin |
| POST | `/operator/orders/:id/collected` | locker operator (own fridges) or admin |
| PUT | `/operator/compartments/:id` | locker operator (own fridges) or admin |

## /owner

| Method | Path | Who |
|---|---|---|
| POST | `/owner/claim` | signed in |
| GET | `/owner/summary` | signed in |
| PUT | `/owner/payout` | signed in |

## /photo

| Method | Path | Who |
|---|---|---|
| GET | `/photo/:id}` | public |

## /tg

| Method | Path | Who |
|---|---|---|
| POST | `/tg/connect` | public |
| POST | `/tg/webhook` | Telegram (secret header) |
