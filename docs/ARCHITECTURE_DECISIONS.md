# Architecture decisions

Short records of decisions that shape the codebase. Newest last. Each says what was decided, why, and what
would make us revisit it.

## ADR-001 — Keep Cloudflare Workers + D1 for the pilot (2 Dec 2026)

**Decision.** The backend stays on Cloudflare Workers (Hono, TypeScript) with Cloudflare D1 (SQLite), instead of
the NestJS + PostgreSQL + Prisma + Redis/BullMQ on a VPS listed in the master instruction. Approved by the owner.

**Why.** The platform is already live on this stack with 247 end-to-end checks passing; rewriting it before the pilot
adds risk without adding features. It costs ≈ $0–5/month, needs no server maintenance, and includes HTTPS, scaling
and point-in-time restore (D1 Time Travel, 30 days).

**How the instruction's components map:**

| Instruction | Used instead |
|---|---|
| NestJS modules | Hono routes + one module per domain in `apps/api/src/*.ts` (orders, sales, freshness, refunds, lowstock, pilot, owners, bookings, review, bot, money) |
| PostgreSQL + Prisma migrations | D1 (SQLite) + numbered SQL migrations in `apps/api/migrations` |
| DB transactions | `DB.batch()` (atomic) + conditional updates (`… WHERE qty >= ?`) with explicit rollback |
| Redis + BullMQ | Cron Triggers today; Cloudflare Queues when real background jobs are needed |
| Docker + VPS + Caddy | Workers + GitHub Pages / Cloudflare Pages (HTTPS included); local dev with `wrangler dev` |
| Locker connections | HTTPS from the reader today; Durable Objects for a live per-fridge connection later |

**Keeping a move possible.** Plain SQL only (no D1-specific features), money as integers, business rules in modules
rather than in route handlers, and end-to-end tests that talk HTTP — so a later port to PostgreSQL can be checked
against the same tests.

**Revisit when:** the database nears D1's 10 GB limit, we need long multi-step transactions D1 can't express,
locker hardware needs a protocol Workers can't serve (e.g. raw MQTT without a bridge), or hosting must move.

## ADR-002 — No Docker for development (2 Dec 2026)

**Decision.** Local development uses `wrangler dev` (local D1 file) and `next build`/`next dev`; no Docker containers.
The old `Dockerfile`, `docker-compose.yml` and `Caddyfile` stay as an optional way to self-host the static website.

**Why.** There is no PostgreSQL or Redis to run locally (ADR-001); `wrangler dev` runs the same Worker runtime as
production.

## ADR-003 — Staging environment (2 Dec 2026)

**Decision.** A separate staging Worker (`cakeout-api-staging`) with its own D1 database (`cakeout-staging`) and a
staging website served as static files by a Worker (`cakeout-staging.cakeout-api.workers.dev`,
config `apps/web/wrangler.staging.jsonc`). Deploy both with `npm run deploy:staging`. Staging never shares secrets or data with production. Unfinished work is shown there, not on
cakeout.uz. Since 1 Jan 2027 it may have a Telegram bot of its own (`npm run test-bot`, which refuses the live bot); `TEST_SITE=1` marks it as the
test site, and it only uses the bot whose number is in `TEST_BOT_ID`, whatever token is stored there. Before that it never sent messages (`TG_DRY_RUN=1`, still used for local development).

## ADR-004 — Branches and releases (2 Dec 2026)

**Decision.** Work happens on `claude/<task>` / `codex/<task>` branches; the owner approves merges to `main`.
A merge to `main` publishes the website; the production API and database are only updated from the owner's Mac
after the owner says yes. Pull requests run type checks, lint, unit and end-to-end tests in GitHub Actions.

**Note.** The Workers Free plan allows 5 cron triggers per account: production uses 2 and staging 2. A new scheduled
job needs one of the free slots, or staging's crons removed, or Workers Paid (≈ $5/month).

## ADR-005 — Biome for linting (2 Dec 2026)

**Decision.** Lint both apps with Biome (one dev dependency at the repository root, `biome.json`), not ESLint.

**Why.** The project uses TypeScript 7; `typescript-eslint` only supports TypeScript below 6.1. Biome doesn't depend on
the TypeScript compiler. Pure style rules are off; rules that catch bugs are errors; React hook dependencies and
accessibility hints are warnings (46 at the time of adoption) to work through over time. Formatting is not enforced,
so existing files aren't rewritten.

## ADR-006 — Roles, payments and audit without rebuilding tables (2 Dec 2026)

**Decision.** Roles from the master instruction map as follows, without rebuilding the `users` table (live rows and
foreign keys stay untouched):

| Instruction role | How it's stored |
|---|---|
| CUSTOMER | `users.role = 'customer'` |
| SUPPLIER_OWNER | `users.role = 'provider'` + `suppliers.owner_tg_id` |
| SUPPLIER_STAFF | `user_roles` (`supplier_staff`, `supplier_id`) — invited by the owner; orders and stock only |
| LOCKER_OPERATOR | `user_roles` (`locker_operator`, `point_id` or NULL = all fridges) |
| COURIER | `user_roles` (`courier`, `point_id`) — permissions arrive with delivery runs |
| ADMIN | `users.role = 'admin'` — granted by a super admin |
| SUPER_ADMIN | Telegram ids in the `ADMIN_TG_IDS` secret — can't be demoted through the API |

Payments: one `payments` row per successful charge (unique provider + reference) and every provider callback in
`payment_events` (deduplicated), so repeated callbacks are visible and harmless. Audit: every write under `/admin`,
`/provider` and `/owner` is logged automatically by middleware with sensitive fields masked; door openings are logged
where they happen.

## ADR-007 — Smart locker protocol (simulated until hardware is chosen) (13 Dec 2026)

**Decision.** Readers talk HTTPS to the API with their own device id + key (ADR in Phase 3a):
`POST /locker/scan` (QR/PIN) → the server opens *the order's compartment* by queuing an `open` command;
the reader polls `GET /locker/commands` and acknowledges each (`POST /locker/commands/:id/ack`, `ok:false` = didn't
open → alert); commands expire after 60 s so a late poll never opens a door. The reader reports `door_opened`,
`door_closed`, `temperature`, `heartbeat`, `lock_fault` to `POST /locker/events`. **Collection is confirmed only by
the door-closed event** after the pickup opening (or an operator override with a reason, audited); a scan alone
never marks an order collected. Loading works the same way: staff reserve a compartment, the door-closed event makes
the order ready and messages the customer. Alerts (admins + that fridge's operators, once per incident): temperature
outside the fridge's range, reader silent for 10 min, door opened for pickup but not confirmed within 5 min, lock
faults, failed opens. Refrigeration itself never depends on the internet — the server only monitors.

**Revisit when** the controller is chosen: if it can't poll HTTPS (e.g. MQTT-only), add a bridge or a Durable Object
per fridge holding a WebSocket; the commands/events tables stay the same.
