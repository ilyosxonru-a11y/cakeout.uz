# CakeOut.uz — Phase 1 technical audit

Date: 2 December 2026 · Repository state: `main` at `43db826` · Auditor: Claude (Claude Code)
No application files were changed during the audit; this report and `DEVELOPMENT_PROGRESS.md` are the only additions.

## 1. Summary

CakeOut is **already a working, live marketplace**, not a mock-up. The website, Telegram Mini Apps, bot and API
are in production, and the site runs on the live API (demo mode is only a fallback). What exists covers most of
the business flow the master instruction describes: multi-supplier catalog, per-supplier order parts, fridge stock
by product/variant/location, stock reservations, payments (demo + Telegram Payments path), a pickup QR that opens a
fridge (simulated), refunds with a ledger, Telegram notifications, and admin / supplier / fridge-owner dashboards.

The main difference from the instruction is the **backend platform**. The instruction asks for NestJS +
PostgreSQL + Prisma + Redis/BullMQ on a VPS. The live backend is a **Cloudflare Worker (Hono) + Cloudflare D1
(SQLite)**, with the website on GitHub Pages. Section 6 compares the two; that choice needs the owner's decision
before Phase 2 can start, because it decides what nearly every later phase builds on.

Checks at audit time: 9 end-to-end suites (247 checks) and 6 unit-test files (31 tests) — all passing at the last
run on 1 December; `npm audit --omit=dev` reports 0 vulnerabilities in both apps.

## 2. Current architecture

```mermaid
flowchart LR
  subgraph Clients
    W[Website cakeout.uz<br/>Next.js static export]
    MA[Telegram Mini Apps<br/>customer · partner · owner]
    BOT[Telegram users<br/>@CakeOutUzBot chats]
    LK[Fridge QR reader<br/>simulated: /locker/ page]
  end
  subgraph GitHub
    GP[GitHub Pages<br/>static hosting + HTTPS]
    GA[GitHub Actions<br/>build on push to main]
  end
  subgraph Cloudflare
    API[Worker cakeout-api<br/>Hono REST · 62 routes]
    CRON[Cron triggers<br/>01:00 rent · hourly freshness]
    D1[(D1 / SQLite<br/>11 migrations)]
  end
  TG[Telegram Bot API<br/>messages · Login · Payments]
  W & MA -- HTTPS JSON + Bearer session --> API
  GA --> GP --> W
  LK -- POST /locker/scan --> API
  API <--> D1
  CRON --> API
  API -- sendMessage / invoices --> TG
  TG -- webhook /tg/webhook --> API
  TG --> BOT
```

| Layer | Today | Notes |
|---|---|---|
| Frontend | Next.js 16 static export, React 19, TypeScript 7, Leaflet + OpenStreetMap | `apps/web`; 13 pages, 19 components |
| Hosting (web) | GitHub Pages, custom domain via Eskiz DNS | auto-deploy on push to `main` touching `apps/web/**` |
| Backend | Cloudflare Worker, Hono 4, TypeScript | `apps/api/src` (~2 200 lines), one dependency (`hono`) |
| Database | Cloudflare D1 (SQLite), region EEUR | 11 numbered SQL migrations; point-in-time restore (D1 Time Travel) |
| Jobs | Cloudflare Cron (2 schedules) | rent accrual, freshness reminders |
| Auth | Telegram Login Widget + Mini App initData (HMAC verified), signed 30-day session token | roles: customer, provider, admin; fridge owners by ownership |
| Payments | Demo pay page (`DEMO_PAYMENTS=1`); Telegram Payments (Click/Payme/Uzum providers) wired, tokens not set | no direct Click/Payme merchant API yet |
| Notifications | Telegram Bot API, Uzbek + Russian | customers, suppliers, admins |
| Unused | `Dockerfile`, `docker-compose.yml`, `Caddyfile` (Phase 0 static-site container), `apps/miniapp/` (empty), `.env.example` (old) | safe to remove or repurpose |

## 3. What exists (by area)

**Pages** (`apps/web/app`): home (cake hero + pickup map), catalog, product (`/product/[id]` pre-built + `/product/view?id=` for
partner products), cart, pay (demo payment), orders (My orders + QR), points, providers (partner landing), partner
(Partner Mini App), owner (fridge-owner Mini App), admin, locker (door simulator).

**Catalog & product details:** categories, product cards, photos (Unsplash for samples, uploaded photos in D1),
supplier info, ready time, ingredients, allergens, nutrition per portion/whole, weight; sale variants **whole /
portion / by kg** with stock left and "fresh until" per fridge.

**Cart & checkout:** cart in the browser (`co.cart`), lines per variant, weight totals, split by supplier; server
recalculates prices, reserves stock (30-minute hold), creates the order; demo pay page → paid → QR + 6-digit code.

**Suppliers:** apply → admin approval → payout account (bank / Click / Payme wallet, masked) → product submission with
photos → CakeOut approval → load fridges (quantity + best-before) → accept / reject / ready orders (app + bot buttons)
→ earnings, monthly income, low-stock and expiry alerts, cell bookings.

**Pickup points / fridges:** 8 sample points + admin-created real points (map picker), cell capacity, owner
contracts (rent or %), owner invites, sample-catalog switch.

**Money:** fees in basis points frozen per order; ledger `order_splits` (CakeOut / fridge owner / supplier, refunds
as negative rows); payouts marked by admin; rent accrual.

**Localization:** Uzbek Latin, Uzbek Cyrillic (generated + overrides), Russian, English (~1 650 lines in `lib/i18n.ts`);
own Uzbek date names.

**Telegram:** one bot for everything; deep links (`pay_…`, `own_…`); admin approval buttons; supplier order buttons;
menu buttons per role; channel + group links.

**Mock / sample data:** `lib/data.ts`, `lib/composition.ts`, `lib/sale.ts` hold the bundled sample catalog used only when
no API URL is configured; the live database has the same samples flagged `is_demo`.

**Browser storage:** `co.lang`, `co.point`, `co.cart`, `co.user` (display copy of the user), `co.token` (session).

**Temporary / simulated functionality (clearly not production):**
- Demo payments approve instantly (`DEMO_PAYMENTS=1`).
- Fridge door: `/locker/` simulator; one global `LOCKER_KEY` for devices (not set yet); no hardware protocol.
- `POST /auth/dev` login (only works when `TG_DRY_RUN=1`, i.e. locally).

**Tests:** `apps/api/test` (unit: auth, money, bookings, owners, review, refunds) and `apps/api/scripts/e2e*.mjs`
(end-to-end against a local Worker: orders, bookings, owners, review, sales, freshness, refunds, low stock, pilot).
No frontend tests; no linter configured; TypeScript strict checks pass in both apps.

## 4. Requirements in the master instruction vs. today

Legend: ✅ exists · 🟡 partial · ❌ missing

| Requirement | Status | Notes |
|---|---|---|
| Multi-supplier orders, per-supplier parts | 🟡 | per-supplier status on order lines; no separate `suborders` table |
| Inventory by supplier × variant × location | ✅ | `point_stock` (product → supplier) |
| Transaction-safe reservations | ✅ | atomic conditional updates + rollback; D1 has no interactive transactions |
| Integer money + explicit currency | 🟡 | integer UZS; currency implicit |
| Auditable financial operations | 🟡 | ledger + refunds table; no general audit log |
| Pickup credentials hashed, single-use, time-limited | 🟡 | QR is HMAC-signed and single-use (order becomes collected); 6-digit code stored in plain text; no expiry |
| Lockers / compartments / temperature / door events / commands | 🟡/❌ | points + cell counts + bookings; no compartment records, sensors, commands or events |
| Payments + payment events + webhook signatures | 🟡 | Telegram Payments path + demo; no payment-events table; no direct Click/Payme callbacks |
| Refunds, ledger, commission, supplier payables | ✅ | |
| Roles CUSTOMER … SUPER_ADMIN | 🟡 | customer / provider / admin + owner; no supplier staff, courier, locker operator, super-admin |
| Supplier employee accounts | ❌ | |
| Supplier verification documents | ❌ | |
| Customer registration/login/profile/history | 🟡 | Telegram sign-in + order history; no separate profile page |
| Telegram notifications (order, paid, accepted, ready, collected, refund, expiry, low stock) | ✅ | missing: loaded-into-locker, pickup reminder, temperature, locker offline |
| Admin dashboard | 🟡 | approvals, moderation, fees, reports, balances, payouts, refunds, low stock, pilot; no customer list, payments list, audit log, locker/temperature monitoring |
| Idempotent order creation | ❌ | a double tap can create two orders |
| Idempotent payment callbacks | ✅ | `onPaid` is idempotent |
| Rate limiting | ❌ | none (door scan, PIN, login) |
| API versioning (`/v1`) | ❌ | |
| Input validation | 🟡 | hand-written checks per route; no schema library |
| Staging environment | ❌ | local + production only |
| Backups | 🟡 | D1 Time Travel (point-in-time, 30 days) — no exported off-site backup |
| CI tests | ❌ | CI only builds/publishes the website |
| Linting | ❌ | |

## 5. Risks found

1. **No rate limiting** on `/locker/scan`, login and order endpoints — the 6-digit backup code could be guessed if a
   device key leaked. Priority: high before real lockers.
2. **Pickup code stored in plain text**; QR has no expiry. Priority: high before real lockers.
3. **One shared `LOCKER_KEY`** for every fridge. Priority: medium (per-device keys needed).
4. **No order-creation idempotency key.** Priority: medium.
5. **No staging**: every merge to `main` publishes the website. Priority: medium.
6. **No CI test run** on pull requests. Priority: medium.
7. **Sessions can't be revoked** before their 30 days. Priority: low/medium.
8. Old `README.md`, `.env.example`, Docker/Caddy files describe Phase 0 and can mislead other tools. Priority: low.

## 6. Architecture decision needed before Phase 2

| | **A. Keep Cloudflare (recommended for the pilot)** | **B. Move to NestJS + PostgreSQL + Prisma + Redis on a VPS** |
|---|---|---|
| Work | Close the gaps in place (sections 4–5); keep everything live | Rewrite the whole server (62 routes, ~2 200 lines) and the 247 end-to-end checks; move live data; rebuild deploys |
| Running cost | Free tier today; Workers Paid ≈ $5/month when traffic grows | VPS ≈ $10–40/month + backup storage, plus your time for server updates and monitoring |
| Operations | No servers to patch; HTTPS, scaling and point-in-time restore built in | You own the server: OS updates, Postgres/Redis upkeep, backups, uptime |
| Jobs / queues | Cron Triggers (in use); Cloudflare Queues as the BullMQ equivalent | BullMQ on Redis |
| Lockers | Durable Objects can hold a live connection per fridge (door commands + acknowledgements) | Any protocol (MQTT broker, websockets) on the VPS |
| Database | SQLite: atomic batches, no long transactions, 10 GB per database | PostgreSQL: full transactions, row locks, richer types, Prisma |
| Hiring / tooling | Smaller ecosystem for Hono/D1 | Very common stack; easier to hand over |
| Risk | Low — nothing working is rebuilt | Higher — a rewrite of a working system before the pilot |

My recommendation: **A for the pilot**, keeping the data model portable (plain SQL, no D1-only features) so a move to
PostgreSQL stays possible later if the business needs it.

## 7. Recommended development sequence

**If A (keep Cloudflare):**
1. Foundation: progress file, lint + CI test run on pull requests, staging Worker + staging database, refresh README/env examples, `/v1` API prefix (old paths kept working).
2. Security first: rate limiting, hashed + expiring single-use pickup credentials, per-device locker keys, order idempotency keys, schema validation.
3. Data model gaps: explicit suborders, payment + payment-event records, audit log, currency field, extra roles (supplier staff, locker operator, courier, super-admin), supplier documents.
4. Smart locker (simulated): lockers → compartments, assignment, loading workflow, door/temperature events, commands with acknowledgement, offline alerts, operator override, audit.
5. Notifications + admin: missing events (loaded, reminder, temperature, offline), customer/payment/audit/locker views.
6. QA pass (race on last item, duplicate callbacks, replayed QR, wrong PINs, door failures …), backup export drill.
7. Real payments once merchant accounts exist; locker hardware once the controller is chosen; pilot launch checklist.

**If B (NestJS + PostgreSQL):** foundation and new backend skeleton first, then port module by module behind the
same API shapes, keep the Cloudflare API live until the new one passes the same end-to-end checks on staging, then
switch over with a data migration and a rollback plan.
