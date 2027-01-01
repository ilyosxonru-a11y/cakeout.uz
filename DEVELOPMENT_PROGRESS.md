# CakeOut.uz — development progress

Follows the master development instruction (phases 1–11). Updated at the end of every phase.

## Current phase
**All 11 phases of the software roadmap are done.** Production still runs the 1 December version. What remains needs the
owner: see `docs/PILOT.md` §1 (approval to release, merchant account, fridge hardware, location, bakeries, operator,
refund decisions).

## Completed
| Phase | Result | Commit |
|---|---|---|
| 13 — Bakery app | CakeOut Hamkor (`apps/web/baker/`, `/partner/`) for Telegram, Android and the browser, replaces the old partner dashboard: accept/decline, baking list, map, **loading door by door** with the fridge's sticker, new cakes by photo, money. Migration 0018: `door_items`, daily limits, days off, closed bakeries, warnings about unanswered orders. The customer app offers ready whole cakes and only days that work. Second Android app `apps/android/hamkor.conf` (camera, gallery, scanner). Test site: sample bakery with made-up customers, and a test bot of its own (`npm run test-bot`). Guide `docs/BAKERY_APP.md`; `e2e-bakery` (86 checks), `e2e-test-bakery` (28) | branch `feature/bakery-app` |
| 12 — Customer app | One customer app for Telegram, Android and the home page (`apps/web/customer/`, `/app/`), phones first; Admin → **App design** (colours, sections, features, texts, live preview, undo); pickup day for cakes, ratings, sign-in through the bot from outside Telegram (migration 0017); Android app `apps/android/`; guide `docs/CUSTOMER_APP.md`; `e2e-customer-app` (41 checks). **Version 1.1.0 after the owner's test:** Map tab with every fridge, photos instead of drawings, kinds of cake, photo gallery; on the test site 25 more sample products, fridges that are never empty and orders that move on by themselves (`src/testplay.ts`, staging only, `e2e-test-play` 12 checks) | branch `feature/customer-app` |
| 1 — Technical audit | `docs/TECHNICAL_AUDIT.md`: architecture diagram, inventory, requirement gap table, risks, decision, sequence | `2d0f768` |
| 11 — Pilot launch preparation | `docs/PILOT.md` (blockers, launch checklist, bakery onboarding, loading, customer sign, refund rules, emergencies, daily list, targets), `PAYMENTS.md`, `LOCKER_HARDWARE.md`, `SYSTEM.md`, generated `API.md`; admin **Pilot results** (`GET /admin/metrics`); customer help page `/help/`; **upgrade test** (live version's data → this version: 15 tables, 301 rows unchanged); `e2e-live` (demo payments off, cart → collected); fixes: public catalog exposed fridge-owner columns, demo/real payment had two switches (now one, on the server), "demo version" footer goes away when samples are hidden, admin page overflowed on phones; tests run in parallel (~25 s) | branch `feature/pilot-launch` |
| 10 — Production deployment prep | `/health/deep` (database, migrations vs `EXPECTED_MIGRATIONS`, demo-payments flag; 503 when unhealthy); structured error logs + Telegram alert to admins (max 1 per 10 min); Workers Logs on (prod + staging); `npm run release -- --confirm=<commit>` (main only, clean, up to date → all checks → DB restore point + previous API version logged → migrations → API → health → push main for the website; prints rollbacks); GitHub "Uptime" workflow every 15 min (email; optional Telegram); `docs/DEPLOYMENT.md` (environments, release, migrations, rollback, monitoring, recovery runbook, api.cakeout.uz options) | see git log (`Phase 10: production deployment preparation`) |
| 9 — Security, testing & QA | `docs/SECURITY_REVIEW.md` (8 findings fixed: operator role checked first, CORS localhost dev-only, security headers, text limits, PIN daily cap 40 + staff alert on lockouts, uncollected-order alert (migration 0016), dev dependency `ws` → Wrangler 4.173.1, dead code; critical launch items: demo payments off, real reader keys — demo-payments item added to the admin readiness checklist); `e2e-qa` (last-item race, supplier and customer isolation, uncollected, CORS/headers, limits, daily cap); `docs/TESTING.md` maps every scenario from the brief to its test; backup drill on staging (Time Travel restore + export/import) → `docs/BACKUP.md` | see git log (`Phase 9: security, testing and QA`) |
| 8 — Notifications & administration | Customer notices: supplier accepted; everything prepared ("on its way to the fridge"); **"ready" now means loaded into the fridge** (set by loading, with compartment + PIN) — suppliers marking ready no longer tell customers to come; pickup reminder once when <12 h are left on the code (migration 0015, Tashkent time). Admin: orders list (search, status/fridge filters) with detail (items, payments + events, locker timeline, audit), customers list (orders, spend), door readers (add with key shown once, list, disable), audit log viewer. Operator routes check the role before reading the request. Partner settlements: existing monthly table (sales, commission, net, paid out) + "still owed" on the overview | see git log (`Phase 8: notifications and administration`) |
| 7 — Smart locker (simulated) | Migration 0014: `compartments` (one per cell, created for every fridge and kept in sync with capacity), `locker_assignments`, `locker_commands` (open with ack, 60 s expiry), `locker_events`, fridge temperature range + health columns; loading workflow (reserve → door closed → order ready + customer message with compartment and PIN); scan opens the order's compartment, collection only on door-closed (code used first, given back if it can't open); demo auto-loads unloaded orders; alerts (temperature, offline 10 min, unconfirmed door 5 min, lock fault, failed open) to admins + that fridge's operators, once per incident; operator override with reason; admin emergency open with reason; out-of-service compartments; full refund cancels the assignment and asks staff to empty it; operator page `/operator/`; simulator gets close-door + temperature + heartbeat; ADR-007 | see git log (`Phase 7: smart locker`) |
| 6 — Payments | `providers.ts`: simulated (demo) / Telegram Payments (per-method token) / direct Click-Payme-Uzum listed as "needs merchant docs" (no invented APIs); `GET /payments/methods`; checkout refuses methods nobody can pay with (`payment_method_unavailable`); 30-minute hold returned to the customer + countdown on the pay page; late payments refused (`hold_expired`, order cancelled, stock back); Telegram pre-check declined after the hold; hourly cron releases expired holds; simulated declines logged (`failed`) with retry; finance report `GET /admin/finance` (payments, refunds, CakeOut commission, fridge-owner shares, supplier payables, still owed) + admin Finance section with CSV | see git log (`Phase 6: payments`) |
| 5 — Accounts & supplier management | `PUT /me` (phone, bot language); profile page `/profile/` (roles, shortcuts, sign out) + menu link; partner app staff mode (Orders/Fridge/Help only, no money, no warning-level edits), join by `/partner/?staff=<code>` or bot link; owner Account tab: Team (invite link, staff list, remove) + Documents (upload, status, open); admin: People & access (admins, locker operators, couriers) + supplier document review; staff overview hides money | see git log (`Phase 5: accounts and supplier management`) |
| 4 — Frontend on real data | Live mode never shows the bundled sample catalog: loading skeleton, honest error + "Try again" (home, catalog, product, cart, points, supplier); catalog/stock responses validated before use; new supplier profile page `/supplier/?id=` linked from product pages and cards | see git log (`Phase 4: frontend on real data`) |
| 3b — Data model | Migration 0013: `order_suborders`, `payments` + `payment_events` (dedup, duplicate callbacks logged), `audit_log` (automatic for /admin, /provider, /owner writes, masked; door opens), currency columns, `user_roles` (supplier staff, locker operator, courier) + super admin rules, staff invites (web + bot link), private `supplier_documents`; API for all of it; CORS fix for `Idempotency-Key`; docs `DATABASE.md`, ADR-006 | see git log (`Phase 3b: data model`) |
| 3a — Security hardening | Migration 0012; rate limits (failed logins/IP, orders/user, wrong codes/fridge); pickup QR (128-bit) + PIN stored only as keyed hashes, single-use, 72 h expiry, re-issue; per-device door-reader keys bound to one fridge (global `LOCKER_KEY` removed); `Idempotency-Key` on order creation; website shows expiry + sends the key; bot messages use the PIN | see git log (`Phase 3a: security hardening`) |
| 2 — Development foundation | Decision records, README/env refresh, root scripts, Biome lint, one-command e2e runner, CI on pull requests, staging (API + DB + website), staging test-login key | see git log (`Phase 2: development foundation`) |

## Files changed
- Phase 1: added `docs/TECHNICAL_AUDIT.md`, `DEVELOPMENT_PROGRESS.md`. No application code changed.
- Phase 2: added `docs/ARCHITECTURE_DECISIONS.md` (ADR-001…005), `package.json` + `package-lock.json` (root scripts, Biome),
  `biome.json`, `scripts/setup-dev.mjs`, `scripts/deploy-staging.mjs`, `apps/api/scripts/run-e2e.mjs`,
  `.github/workflows/checks.yml`, `apps/web/wrangler.staging.jsonc`, `apps/web/.env.example`; rewrote `README.md`,
  `.env.example`, `apps/api/.dev.vars.example`; updated `AGENTS.md`, `.gitignore`, `apps/api/wrangler.toml` (staging env),
  `apps/web/package.json` (typecheck script); `apps/api/src/index.ts` + `env.ts` (`DEV_LOGIN_KEY` guard on `/auth/dev`);
  lint fixes in `apps/web/{app/locker/page.tsx,components/PointsMap.tsx,components/QrTicket.tsx,lib/api.ts,lib/sale.ts}`
  and `apps/api/scripts/e2e*.mjs` (`let` → `const`).

- Phase 3a: added `apps/api/migrations/0012_security.sql`, `apps/api/src/security.ts`, `apps/api/scripts/e2e-security.mjs`;
  changed `apps/api/src/{index,orders,sales,env}.ts`, `apps/api/scripts/{e2e-sales,run-e2e}.mjs`, `.dev.vars.example`,
  `apps/web/{lib/api.ts,lib/i18n.ts,app/cart/page.tsx,app/orders/page.tsx,app/pay/page.tsx,app/locker/page.tsx,components/QrTicket.tsx}`.

- Phase 3b: added `apps/api/migrations/0013_data_model.sql`, `apps/api/src/{payments,audit,staff}.ts`,
  `apps/api/scripts/e2e-datamodel.mjs`, `docs/DATABASE.md`; changed `apps/api/src/{index,orders,refunds,bot}.ts`,
  `apps/api/scripts/run-e2e.mjs`, `docs/ARCHITECTURE_DECISIONS.md`.

- Phase 4: added `apps/web/components/CatalogGate.tsx`, `apps/web/app/supplier/page.tsx`; changed `apps/web/lib/{store.tsx,api.ts,data.ts,i18n.ts}`,
  `apps/web/app/{page.tsx,catalog/page.tsx,cart/page.tsx,points/page.tsx,product/[id]/ProductView.tsx,globals.css}`, `apps/web/components/ProductCard.tsx`.

- Phase 5: added `apps/web/app/profile/page.tsx`, `apps/web/components/{PartnerTeam,AdminAccess}.tsx`, `apps/api/scripts/e2e-accounts.mjs`;
  changed `apps/api/src/index.ts`, `apps/api/scripts/run-e2e.mjs`, `apps/web/{app/partner/page.tsx,app/admin/page.tsx,components/PartnerDashboard.tsx,components/Telegram.tsx,lib/store.tsx,lib/telegram.ts,lib/i18n.ts,app/globals.css}`.

- Phase 6: added `apps/api/src/{providers,finance}.ts`, `apps/api/test/providers.test.ts`, `apps/api/scripts/e2e-payments.mjs`,
  `apps/web/components/AdminFinance.tsx`; changed `apps/api/src/{index,bot}.ts`, `apps/api/scripts/run-e2e.mjs`,
  `apps/web/{app/pay/page.tsx,app/cart/page.tsx,app/admin/page.tsx,lib/api.ts,lib/i18n.ts,app/globals.css}`.

- Phase 7: added `apps/api/migrations/0014_lockers.sql`, `apps/api/src/locker.ts`, `apps/api/scripts/e2e-locker.mjs`, `apps/web/app/operator/page.tsx`;
  changed `apps/api/src/{index,security,refunds}.ts`, `apps/api/scripts/{e2e-sales,e2e-refunds,run-e2e}.mjs`,
  `apps/web/{app/locker/page.tsx,app/admin/page.tsx,app/profile/page.tsx,lib/i18n.ts,app/globals.css}`, `docs/ARCHITECTURE_DECISIONS.md`.

- Phase 8: added `apps/api/migrations/0015_pickup_reminders.sql`, `apps/api/scripts/e2e-admin.mjs`, `apps/web/components/AdminOps.tsx`;
  changed `apps/api/src/{index,orders,locker,refunds}.ts`, `apps/api/scripts/{e2e,run-e2e}.mjs`, `apps/web/{app/admin/page.tsx,lib/i18n.ts,app/globals.css}`.

- Phase 9: added `apps/api/migrations/0016_uncollected.sql`, `apps/api/scripts/e2e-qa.mjs`, `docs/{SECURITY_REVIEW,TESTING,BACKUP}.md`;
  changed `apps/api/src/{index,security,locker,review,pilot,env}.ts`, `apps/api/package-lock.json`, `apps/api/scripts/run-e2e.mjs`,
  `apps/web/{components/AdminPilot.tsx,lib/i18n.ts}`, `.gitignore`.

- Phase 10: added `scripts/release.mjs`, `.github/workflows/uptime.yml`, `docs/DEPLOYMENT.md`; changed `apps/api/src/index.ts`,
  `apps/api/wrangler.toml` (observability), `apps/api/scripts/e2e-admin.mjs`, `package.json` (release), `.gitignore`.

## Environments created in Phase 2 (Cloudflare, free tier)
- D1 `cakeout-staging` (EEUR), Worker `cakeout-api-staging` (own random secrets, `TG_DRY_RUN=1`, `DEMO_PAYMENTS=1`),
  Worker `cakeout-staging` (static website). Production untouched (API not redeployed in Phase 2).
- Free plan limit: 5 cron triggers per account — 4 used (production 2, staging 2).

## Tests (end of Phase 13)
- 47 unit tests, 21 end-to-end suites (593 checks), upgrade test (36 checks, also from `feature/customer-app`), website builds.
- Bakery app on an Android 15 test phone: camera, gallery, scanner, back button, start; every screen in four languages from 320 px up.
- Not tested: a real phone, sign-in inside Telegram (needs the test bot), a real fridge.

## Tests (end of Phase 11)
- 36 unit tests, 17 end-to-end suites (426 checks), upgrade test (29 checks), lint 0 errors / 46 warnings, website builds.
- Staging: help page and Pilot results checked in the browser, desktop and phone width.
- Not tested: a real payment provider, any real fridge hardware, the uptime workflow (runs only from `main`).

## Tests (end of Phase 10)
- `npm run check` (0 errors / 46 warnings, 36 unit), `npm run test:e2e` (16 suites, incl. deep health matching the 16 migration files).
- Staging `/health/deep`: ok, db true, 16/16 migrations. Release script: refuses without the exact commit (checked); full run NOT executed (needs approval).
- Not exercised: the error-alert path (no safe way to force a server error on staging) and the uptime workflow (runs only from `main`).
- Production NOT changed.

## Tests (end of Phase 9)
- `npm run check`: 0 lint errors / 46 warnings, 36 unit tests; `npm run test:e2e`: 16 suites / 403 checks (new `e2e-qa`: 17); `npm audit`: 0 vulnerabilities (root, API, web).
- Backup drill on staging: Time Travel restore undid a simulated mistake; export → import into an empty DB matched counts.
- Staging (migration 0016) deployed; security headers present. Production NOT changed.

## Tests (end of Phase 8)
- `npm run check`: 0 lint errors / 46 warnings, 36 unit tests; `npm run test:e2e`: 15 suites / 386 checks. New `e2e-admin` reads every route from the source and calls each admin / partner / operator route as an anonymous visitor (expects 401) and as a plain customer (expects 403), plus every locker route — it found 3 operator routes that leaked "not found"/"bad request" before the permission check (fixed).
- Staging (migration 0015): admin orders list + detail (items, payment events, locker timeline, audit) checked in the browser.
- Production NOT changed.

## Tests (end of Phase 7)
- `npm run check`: 0 lint errors / 46 warnings, 36 unit tests; `npm run test:e2e`: 14 suites / 371 checks (new `e2e-locker`: 38; sales and refunds now close the door to complete pickup).
- Browser (local): operator loads an order into A01 → door closed → customer notified; simulator PIN opens A01 → close door → collected.
- Staging (migration 0014): 24 compartments at Chilonzor; load → loaded → scan opens A01, order still "ready" → door closed → picked up.
- Production NOT changed.

## Tests (end of Phase 6)
- `npm run check`: 0 lint errors / 46 warnings, 36 unit tests (new providers tests); `npm run test:e2e`: 13 suites / 333 checks (new `e2e-payments`: 15).
- Staging: `/payments/methods` lists all three via the simulated provider; pay page shows the countdown and the declined-payment notice, retry possible.
- Production NOT changed.

## Tests (end of Phase 5)
- `npm run check`: 0 lint errors / 46 warnings, 31 unit tests; `npm run test:e2e`: 12 suites / 318 checks (new `e2e-accounts`: 11); demo build OK.
- Browser (local): staff sees only Orders/Fridge/Help with "Kamila Desserts xodimi"; owner Account → Team creates an invite link and lists staff; admin People & access shows the super admin and the add form.
- Staging deployed. Production NOT changed.

## Tests (end of Phase 4)
- `npm run check`: 0 lint errors / 46 warnings, 31 unit tests; `npm run test:e2e`: 11 suites / 307 checks; demo build OK.
- Browser (local): supplier page; API stopped → catalog shows error + "Try again" (no sample products); API back → retry loads.
- Staging deployed (supplier page 200). Production NOT changed.
- Known small gap: the pickup-point dropdown lists bundled points until the live catalog loads.

## Tests (end of Phase 3b)
- `npm run check`: type checks pass, lint 0 errors / 46 warnings, 31 unit tests pass.
- `npm run test:e2e`: 11 suites, 307 checks pass (new `e2e-datamodel`: 32).
- Staging (migration 0013): CORS allows `Idempotency-Key`; browser checkout → pay page → paid → QR "valid until … · single use".
- Production NOT changed.

## Tests (end of Phase 3a)
- `npm run check`: type checks pass, lint 0 errors / 46 warnings, 31 unit tests pass.
- `npm run test:e2e`: 10 suites, 275 checks pass (new `e2e-security`: 28).
- Staging (migration 0012 applied, API + website deployed): order with idempotency key → demo pay → QR/PIN → door reader opens once, replay refused; My orders shows "valid until … · single use".
- Production NOT changed (no merge, no deploy, no migration).

## Tests (end of Phase 2)
- `npm run check`: type checks pass, lint 0 errors / 46 warnings, 31 unit tests pass.
- `npm run test:e2e`: 9 suites, 247 checks pass on a fresh local database.
- `npm run build:web`: builds. Staging smoke test: catalog 8 points / 12 products; product page renders; test login refused without key.

## Tests at the start of the roadmap
- API unit tests: 31 passing (`apps/api`: `npx vitest run`).
- End-to-end: 9 suites, 247 checks passing against a fresh local database (run order in `AGENTS.md` §8; `e2e-pilot.mjs` last).
- `npm audit --omit=dev`: 0 vulnerabilities (web and API).

## Outstanding problems (from the audit)
1. ~~No rate limiting~~ — fixed in 3a.
2. ~~Pickup code in plain text; QR without expiry~~ — fixed in 3a (old live test orders get new codes automatically).
3. ~~One shared `LOCKER_KEY`~~ — fixed in 3a (per-device keys; admin UI for them comes with the Phase 7 locker dashboard — API only for now).
4. ~~No idempotency key on order creation~~ — fixed in 3a.
8. ~~Door opening marks the order collected immediately~~ — fixed in Phase 7 (door-closed event or audited override).
5. ~~No staging environment; no CI test run; no linter~~ — fixed in Phase 2 (CI runs once the branch is pushed to GitHub).
6. Sessions not revocable — low/medium.
7. Stale Phase 0 files (`README.md`, `.env.example`, `Dockerfile`, `docker-compose.yml`, `Caddyfile`, `apps/miniapp/`) — low.

## Blockers needing the owner
- ~~Architecture decision~~ — owner chose A (keep Cloudflare) on 2 Dec 2026.
- Owner approval to merge the phase branches into `main` (publishes the website) and to deploy the production API.
- Later: Click/Payme/Uzum merchant accounts + official docs; locker controller, lock and sensor specifications; VPS (only if B).

## Exact next action
The owner tests the bakery app on staging and connects the test bot. The control app (a phone-friendly admin) comes after that, when the owner says so.

Ask the owner to approve the release. After a clear yes: merge `feature/bakery-app` (it contains `feature/customer-app` and `feature/pilot-launch`) into `main` locally, then
`npm run release -- --confirm=<commit>` (tests → restore point → database → API → website), check production, push the
branch and `main`. Then `docs/PILOT.md` §2.
