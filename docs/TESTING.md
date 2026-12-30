# Testing

```bash
npm run check         # types, lint, 36 unit tests, API reference up to date
npm run test:e2e      # 17 end-to-end suites (426 checks) in parallel groups, each on its own fresh local database (~25 s)
npm run test:upgrade  # the live version's data survives the move to this version (~20 s)
npm run build:web     # the website builds
```

**Upgrade test:** starts the version on `origin/main`, lets its own suites fill a database, applies the new migrations and
compares every old row and column, then asks both versions the same questions (balances, income, bookings, orders) and
checks that sign-ins, waiting orders and unpaid orders still work. Run it before every release.

**Launch settings:** `e2e-live` runs with demo payments off and one connected method, from cart to collected.

GitHub Actions runs all four on every pull request (`.github/workflows/checks.yml`).

## Launch scenarios → where they're tested

| Scenario | Suite (`apps/api/scripts/…`) |
|---|---|
| Simultaneous purchase of the last item | `e2e-qa` (5 buyers, 1 item → exactly 1 order) |
| Duplicate payment callbacks | `e2e-datamodel` (same Telegram charge twice → one payment, "duplicate" event) |
| Failed payments, retry | `e2e-payments` (declined → still unpaid → retry succeeds) |
| Expired reservations | `e2e-payments` (pay after 30 min refused, stock back), `e2e-sales` (cancel returns stock) |
| Supplier rejection | `e2e-refunds` (rejected part cancelled, refund queue, no double deduction) |
| Incorrect PIN attempts | `e2e-security` (lockout after 10), `e2e-qa` (daily cap of 40) |
| Replayed QR | `e2e-security`, `e2e-sales` (single use) |
| Expired pickup credentials | `e2e-security` (expired → refused → re-issue), `e2e-qa` (uncollected alert) |
| Locker internet failure | `e2e-locker` (reader silent 10 min → offline alert, once) |
| Door not opening | `e2e-locker` (device reports failed open → alert; commands expire after 60 s) |
| Door remaining open | `e2e-locker` (opened for pickup, not closed in 5 min → alert; operator override with reason) |
| Temperature excursions | `e2e-locker` (out of range → alert once → back in range clears) |
| Customer not collecting | `e2e-admin` (reminder < 12 h left), `e2e-qa` (expired code → staff alert → re-issue) |
| Unauthorized supplier access | `e2e-qa` (other supplier's product, stock, order, documents), `e2e-datamodel` (staff limits) |
| Unauthorized administrator access | `e2e-admin` (every protected route as anonymous and as customer) |
| Refund processing | `e2e-refunds`, `e2e-payments` (finance totals after refund) |
| Database backup and recovery | drill on staging, see `docs/BACKUP.md` (14 Dec 2026: passed) |

Unit tests (`apps/api/test`): auth, money split, bookings, owners, review rules, refund ledger math, payment providers + hold.
