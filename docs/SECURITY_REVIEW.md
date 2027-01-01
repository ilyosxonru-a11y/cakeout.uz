# Security review (Phase 9)

Date: 14 December 2026 · Scope: `apps/api` (Cloudflare Worker + D1), `apps/web` (static site), staging and
production configuration. Method: reading the code route by route, automated checks (`e2e-admin` calls every
protected route as an anonymous visitor and as a customer; `e2e-security`, `e2e-qa`), `npm audit`, and a
backup/restore drill.

Severity: **critical** = blocks a real launch · **high** = fix before real lockers/payments · **medium** = fix soon ·
**low** = accepted or nice to have.

## Fixed in this phase

| # | Finding | Severity | Fix |
|---|---|---|---|
| 1 | Operator routes answered "not found"/"bad request" to customers before checking their role (revealed whether an order exists) | medium | `requireOperator()` checks the role first (found by the new all-routes test) |
| 2 | API accepted browser requests from any `localhost` page in production | low | localhost only when `TG_DRY_RUN=1` (local development) |
| 3 | No `nosniff` / framing / referrer headers on API responses (photos, private documents) | low | headers on every response |
| 4 | Product texts had no maximum length | low | limits: name 120, description 2 000, ingredients 1 500, weight 40 |
| 5 | 6-digit PIN fallback: the 5-minute lockout still allowed ~2 900 wrong tries per fridge per day | high | daily cap of 40 wrong codes per fridge (reader stops until the next day) + alert to staff when any lockout starts |
| 6 | Orders left in a fridge after their code expired were silent | medium | one alert to staff per order (call, re-issue, or refund) |
| 7 | `ws` (inside Wrangler's local dev server) had a high-severity DoS advisory | high (dev only) | `npm audit fix` → Wrangler 4.173.1; 0 vulnerabilities in all three packages |
| 8 | Unused plain-text pickup-code generator left in the code | low | removed |
| 9 | **Found on 30 December, missed by the first review:** the public `/catalog` returned every column of the fridges table, including owner name, Telegram id, payout account and the one-time invite code | high | Columns are listed by name; `e2e-qa` checks the exact public columns and that no owner data appears. |

## Must be done before real customers (critical)

| Item | Why | How |
|---|---|---|
| **Switch off demo payments in production** | With `DEMO_PAYMENTS = "1"` anyone can mark their own order paid for free | Set merchant token(s), set `DEMO_PAYMENTS = "0"` in `apps/api/wrangler.toml` (production vars), release (`docs/PAYMENTS.md`). `e2e-live` tests this mode. The admin readiness checklist now shows this item. |
| **Real door readers get their own keys** | The simulator page is for admins/operators only, but real fridges must use device keys | Admin → Door readers → add one per fridge; put the id + key into the device (shown once). |

## Reviewed and OK

- **Authentication**: Telegram Login Widget and Mini App `initData` are verified with HMAC (bot token), max age 24 h;
  sessions are HMAC-signed, 30 days. Test logins (`/auth/dev`) are off in production (no `TG_DRY_RUN`, no `TEST_SITE`) and need
  `DEV_LOGIN_KEY` on staging. Failed logins: 20 per IP per 10 minutes.
- **Authorization**: every admin, partner, operator and locker route is checked by the all-routes test. Roles are read
  from the database on every request, so removing a role takes effect immediately. Suppliers see only their own
  products, stock, orders and documents; staff see orders and fridges only (no money); customers only their own orders.
- **SQL**: all request values are bound parameters; the only dynamic SQL uses fixed column names / placeholders.
- **Payments**: amounts are computed on the server; Telegram pre-check verifies payer, amount, currency and the
  30-minute hold; each charge is recorded once (duplicates logged); order creation supports idempotency keys.
- **Lockers**: QR token (128-bit) + PIN stored only as keyed hashes, single use, 72 h expiry, bound to the order's
  fridge; collection only on the door-closed event; commands expire after 60 s; per-device keys; all door actions
  and overrides audited.
- **Data exposure**: payout details masked in signed-in answers and the audit log (the public catalog was the exception, #9); supplier documents never public
  (`no-store`, owner + admins only, 404 to others); errors return `server_error` without details.
- **Website**: React escapes all text; the only raw HTML is the QR SVG generated locally; the session token is kept
  in `localStorage` (no third-party scripts on the site besides Telegram's login widget).
- **Secrets**: none in the repository; production secrets are `BOT_TOKEN`, `SESSION_SECRET`, `WEBHOOK_SECRET`,
  `ADMIN_TG_IDS` (Cloudflare); staging has its own random secrets.

## Accepted / later (medium–low)

| Item | Severity | Note |
|---|---|---|
| Sessions can't be revoked before 30 days | medium | roles are checked live, so a removed admin loses access immediately; a "sign out everywhere" can be added if accounts are shared |
| Website security headers (CSP, frame-ancestors) | low | GitHub Pages can't send custom headers; moving the site behind Cloudflare would allow them |
| Uploaded photos are checked by type and size, not decoded | low | served with `nosniff` and only JPEG/PNG/WEBP types are accepted |
| Admin 2-factor is Telegram's own | low | admin access = the Telegram account; protect it with Telegram's 2-step verification |
| Workers Free plan: 5 cron triggers per account (4 used) | low | Workers Paid (~$5/month) if more scheduled jobs are needed |
