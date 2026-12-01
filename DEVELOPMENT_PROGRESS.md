# CakeOut.uz — development progress

Follows the master development instruction (phases 1–11). Updated at the end of every phase.

## Current phase
**Phase 3 — Security and data model** (Cloudflare track, ADR-001). Phase 1 and 2 are done.

## Completed
| Phase | Result | Commit |
|---|---|---|
| 1 — Technical audit | `docs/TECHNICAL_AUDIT.md`: architecture diagram, inventory, requirement gap table, risks, decision, sequence | `2d0f768` |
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

## Environments created in Phase 2 (Cloudflare, free tier)
- D1 `cakeout-staging` (EEUR), Worker `cakeout-api-staging` (own random secrets, `TG_DRY_RUN=1`, `DEMO_PAYMENTS=1`),
  Worker `cakeout-staging` (static website). Production untouched (API not redeployed in Phase 2).
- Free plan limit: 5 cron triggers per account — 4 used (production 2, staging 2).

## Tests (end of Phase 2)
- `npm run check`: type checks pass, lint 0 errors / 46 warnings, 31 unit tests pass.
- `npm run test:e2e`: 9 suites, 247 checks pass on a fresh local database.
- `npm run build:web`: builds. Staging smoke test: catalog 8 points / 12 products; product page renders; test login refused without key.

## Tests at the start of the roadmap
- API unit tests: 31 passing (`apps/api`: `npx vitest run`).
- End-to-end: 9 suites, 247 checks passing against a fresh local database (run order in `AGENTS.md` §8; `e2e-pilot.mjs` last).
- `npm audit --omit=dev`: 0 vulnerabilities (web and API).

## Outstanding problems (from the audit)
1. No rate limiting (door scan, login, orders) — high before real lockers.
2. Pickup code stored in plain text; QR has no expiry — high before real lockers.
3. One shared `LOCKER_KEY` — medium.
4. No idempotency key on order creation — medium.
5. ~~No staging environment; no CI test run; no linter~~ — fixed in Phase 2 (CI runs once the branch is pushed to GitHub).
6. Sessions not revocable — low/medium.
7. Stale Phase 0 files (`README.md`, `.env.example`, `Dockerfile`, `docker-compose.yml`, `Caddyfile`, `apps/miniapp/`) — low.

## Blockers needing the owner
- ~~Architecture decision~~ — owner chose A (keep Cloudflare) on 2 Dec 2026.
- Owner approval to merge the phase branches into `main` (publishes the website) and to deploy the production API.
- Later: Click/Payme/Uzum merchant accounts + official docs; locker controller, lock and sensor specifications; VPS (only if B).

## Exact next action
Phase 3 on branch `claude/phase-3-security`: rate limiting (door scan, PIN, logins, orders), hashed + expiring
single-use pickup credentials, per-device locker keys, order idempotency keys, then data-model gaps (suborders,
payments + payment events, audit log, currency, extra roles, supplier documents). Verify on staging before asking to go live.
