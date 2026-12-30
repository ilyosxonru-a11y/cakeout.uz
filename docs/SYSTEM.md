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
  components/        shared parts; Admin*.tsx are the admin sections, Partner*.tsx the partner app
  lib/               api.ts (server calls), store.tsx (state), sale.ts (portions, weight, stock), i18n.ts (texts)
apps/api/            API (Cloudflare Worker, Hono)
  src/index.ts       all routes; one file per subject next to it (orders, payments, locker, refunds, …)
  migrations/        numbered database changes; never edit one that is live
  scripts/           end-to-end suites, upgrade test
  test/              unit tests
scripts/             staging deploy, release, API reference generator
docs/                this folder
```

## Website notes

- Static files; no server rendering. Live data comes from the API at `NEXT_PUBLIC_API_URL`; without it the site runs on
  bundled samples. In live mode samples are never shown in place of real data: visitors see loading or an error.
- Every text goes through `t("key")` with Uzbek, Russian and English in `lib/i18n.ts`; Uzbek Cyrillic is generated.
- Kept in the browser: `co.token` (session), `co.user`, `co.cart`, `co.point`, `co.lang`. Renaming a key loses
  people's carts and sign-ins, so don't.

## All documents

| | |
|---|---|
| Launch and daily running, bakery onboarding | [PILOT.md](PILOT.md) |
| Payments · Fridge hardware | [PAYMENTS.md](PAYMENTS.md) · [LOCKER_HARDWARE.md](LOCKER_HARDWARE.md) |
| API · Database | [API.md](API.md) · [DATABASE.md](DATABASE.md) |
| Release, monitoring, recovery · Backups | [DEPLOYMENT.md](DEPLOYMENT.md) · [BACKUP.md](BACKUP.md) |
| Tests · Security | [TESTING.md](TESTING.md) · [SECURITY_REVIEW.md](SECURITY_REVIEW.md) |
| Decisions · First audit | [ARCHITECTURE_DECISIONS.md](ARCHITECTURE_DECISIONS.md) · [TECHNICAL_AUDIT.md](TECHNICAL_AUDIT.md) |
