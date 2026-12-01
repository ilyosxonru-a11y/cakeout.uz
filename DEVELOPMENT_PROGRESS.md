# CakeOut.uz — development progress

Follows the master development instruction (phases 1–11). Updated at the end of every phase.

## Current phase
**Phase 1 — Technical audit: done.** Phase 2 is **waiting for the owner's architecture decision**
(keep Cloudflare Workers + D1, or move to NestJS + PostgreSQL + Prisma + Redis on a VPS — see
`docs/TECHNICAL_AUDIT.md` §6). Nearly every later phase depends on this choice.

## Completed
| Phase | Result | Commit |
|---|---|---|
| 1 — Technical audit | `docs/TECHNICAL_AUDIT.md`: architecture diagram, inventory, requirement gap table, risks, decision, sequence | see git log (`Phase 1: technical audit`) |

## Files changed in Phase 1
- Added `docs/TECHNICAL_AUDIT.md`, `DEVELOPMENT_PROGRESS.md`. No application code changed.

## Tests at the start of the roadmap
- API unit tests: 31 passing (`apps/api`: `npx vitest run`).
- End-to-end: 9 suites, 247 checks passing against a fresh local database (run order in `AGENTS.md` §8; `e2e-pilot.mjs` last).
- `npm audit --omit=dev`: 0 vulnerabilities (web and API).

## Outstanding problems (from the audit)
1. No rate limiting (door scan, login, orders) — high before real lockers.
2. Pickup code stored in plain text; QR has no expiry — high before real lockers.
3. One shared `LOCKER_KEY` — medium.
4. No idempotency key on order creation — medium.
5. No staging environment; no CI test run; no linter — medium.
6. Sessions not revocable — low/medium.
7. Stale Phase 0 files (`README.md`, `.env.example`, `Dockerfile`, `docker-compose.yml`, `Caddyfile`, `apps/miniapp/`) — low.

## Blockers needing the owner
- **Architecture decision** (A: keep Cloudflare / B: NestJS + PostgreSQL on a VPS).
- Later: Click/Payme/Uzum merchant accounts + official docs; locker controller, lock and sensor specifications; VPS (only if B).

## Exact next action
After the decision: start Phase 2 on a new branch (`claude/phase-2-foundation`) following the matching sequence in
`docs/TECHNICAL_AUDIT.md` §7.
