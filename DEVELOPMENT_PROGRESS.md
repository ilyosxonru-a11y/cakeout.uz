# CakeOut.uz — development progress

Follows the master development instruction (phases 1–11). Updated at the end of every phase.

## Current phase
**Phase 3 done** (3a security, 3b data model). **Next: Phase 4 — frontend on real data** (loading/error/empty states, API response validation; most pages already use the live API).

## Completed
| Phase | Result | Commit |
|---|---|---|
| 1 — Technical audit | `docs/TECHNICAL_AUDIT.md`: architecture diagram, inventory, requirement gap table, risks, decision, sequence | `2d0f768` |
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

## Environments created in Phase 2 (Cloudflare, free tier)
- D1 `cakeout-staging` (EEUR), Worker `cakeout-api-staging` (own random secrets, `TG_DRY_RUN=1`, `DEMO_PAYMENTS=1`),
  Worker `cakeout-staging` (static website). Production untouched (API not redeployed in Phase 2).
- Free plan limit: 5 cron triggers per account — 4 used (production 2, staging 2).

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
8. Door opening still marks the order collected immediately; door/collection events come in Phase 7.
5. ~~No staging environment; no CI test run; no linter~~ — fixed in Phase 2 (CI runs once the branch is pushed to GitHub).
6. Sessions not revocable — low/medium.
7. Stale Phase 0 files (`README.md`, `.env.example`, `Dockerfile`, `docker-compose.yml`, `Caddyfile`, `apps/miniapp/`) — low.

## Blockers needing the owner
- ~~Architecture decision~~ — owner chose A (keep Cloudflare) on 2 Dec 2026.
- Owner approval to merge the phase branches into `main` (publishes the website) and to deploy the production API.
- Later: Click/Payme/Uzum merchant accounts + official docs; locker controller, lock and sensor specifications; VPS (only if B).

## Exact next action
Phase 4 on branch `claude/phase-4-frontend` (from `claude/phase-3b-data-model`): audit every page for loading /
error / empty states, add light API response validation in `lib/api.ts`, supplier profile page, show "sold out" and
availability consistently; keep design and the four languages. Screens for staff, roles, documents, audit and
payments come in Phases 5 and 8. Ask the owner before merging phase branches to `main` / deploying production.
