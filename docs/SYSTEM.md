# System overview

```mermaid
flowchart LR
  W[Website and Mini Apps<br/>cakeout.uz] --> API
  R[Fridge reader<br/>own key] --> API
  T[Telegram<br/>messages, sign-in, payments] <--> API
  API[API<br/>Cloudflare Worker] <--> DB[(Database<br/>Cloudflare D1)]
  C[Hourly and daily jobs] --> API
  G[GitHub<br/>tests, website publishing, uptime] --> W
```

## Life of an order

`awaiting_payment` → `paid` → `preparing` (a baker accepted) → `ready` (**in the fridge**) → `picked_up` (door closed
after pickup). Also `cancelled` (not paid in 30 minutes, or by the customer) and `refunded`.

## Folders

```
apps/web/            website + Mini Apps (Next.js static export)
  app/               pages: home, catalog, product, supplier, cart, pay, orders, points, profile, help,
                     providers + partner (bakeries), owner (fridge owners), operator, locker (simulator), admin
  customer/          the customer app (/app/ and the home page), see CUSTOMER_APP.md
  baker/             the bakery app (/partner/), see BAKERY_APP.md
  kit/               parts both apps share: look, icons, map, sign-in, scanner
  components/        parts of the other pages; Admin*.tsx are the admin sections
  lib/               api.ts (server calls), store.tsx (state), sale.ts (portions, weight, stock), i18n.ts (texts)
apps/api/            API (Cloudflare Worker, Hono)
  src/index.ts       all routes; one file per subject next to it (orders, checkout, doors, bakery, payments, locker, …)
  migrations/        numbered database changes; never edit one that is live
  scripts/           end-to-end suites, upgrade test
  test/              unit tests
apps/android/        both Android apps, see its README.md
scripts/             staging deploy, test bot, release, API reference generator
docs/                this folder
```

## Website notes

- Static files; no server rendering. Live data comes from the API at `NEXT_PUBLIC_API_URL`; without it the site runs on
  bundled samples. In live mode samples are never shown in place of real data: visitors see loading or an error.
- Every text goes through `t("key")` with Uzbek, Russian and English in `lib/i18n.ts`; Uzbek Cyrillic is generated.
- Kept in the browser: `co.token` (session), `co.user`, `co.cart`, `co.point`, `co.lang`, `co.favs`, `co.cake` (a baker's unfinished
  new cake). Renaming a key loses people's carts and sign-ins, so don't.

## All documents

| | |
|---|---|
| Launch and daily running, bakery onboarding | [PILOT.md](PILOT.md) |
| Customer app · Bakery app | [CUSTOMER_APP.md](CUSTOMER_APP.md) · [BAKERY_APP.md](BAKERY_APP.md) |
| Payments · Fridge hardware | [PAYMENTS.md](PAYMENTS.md) · [LOCKER_HARDWARE.md](LOCKER_HARDWARE.md) |
| API · Database | [API.md](API.md) · [DATABASE.md](DATABASE.md) |
| Release, monitoring, recovery · Backups | [DEPLOYMENT.md](DEPLOYMENT.md) · [BACKUP.md](BACKUP.md) |
| Tests · Security | [TESTING.md](TESTING.md) · [SECURITY_REVIEW.md](SECURITY_REVIEW.md) |
| Decisions · First audit | [ARCHITECTURE_DECISIONS.md](ARCHITECTURE_DECISIONS.md) · [TECHNICAL_AUDIT.md](TECHNICAL_AUDIT.md) |
