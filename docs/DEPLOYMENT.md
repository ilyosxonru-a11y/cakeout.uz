# Deployment, monitoring and recovery

Platform: Cloudflare Workers + D1 for the API, GitHub Pages for the website (ADR-001). No servers to patch;
HTTPS is automatic everywhere.

## Environments

| | Website | API | Database | Secrets | Telegram |
|---|---|---|---|---|---|
| Local | localhost (`next dev` / `out/`) | `wrangler dev` | local file | `apps/api/.dev.vars` (fake) | dry run |
| Staging | cakeout-staging.cakeout-api.workers.dev | `cakeout-api-staging` | `cakeout-staging` | `wrangler secret put X --env staging` | its own test bot (`npm run test-bot`); until then logged, not sent |
| Production | cakeout.uz | `cakeout-api` (cakeout-api.cakeout-api.workers.dev) | `cakeout` | `wrangler secret put X` | @CakeOutUzBot |

Production secrets: `BOT_TOKEN`, `SESSION_SECRET`, `WEBHOOK_SECRET`, `ADMIN_TG_IDS`; later `PAYMENT_TOKEN_CLICK` /
`_PAYME` / `_UZUM`, optional `PICKUP_SECRET`. Production vars live in `apps/api/wrangler.toml` (`DEMO_PAYMENTS`!).

## Release (production) — only with the owner's approval

1. Work is merged into `main` through a pull request (CI green: types, lint, unit, end-to-end, build).
2. The same commit was deployed to **staging** (`npm run deploy:staging`) and checked there.
3. On `main`, run:

   ```bash
   npm run release -- --confirm=<short commit>
   ```

   The script stops at the first problem. In order it: checks branch/clean tree/up to date → runs all checks, including the upgrade test on the live version's data →
   records a **database restore point** and the **previous API version** (`.release-log.jsonl`) → applies pending
   **migrations** → deploys the **API** → waits for `/health/deep` → only then pushes `main` so **GitHub Pages
   publishes the website** (~2 min). It prints the rollback command for each layer.

Order matters: the database first (migrations are additive), the API second (it must understand the new schema and
the old website), the website last (it may call new API routes).

## Database migrations

- Numbered SQL files in `apps/api/migrations/` — never edit one that is live; fix with a new one.
- Additive (`ADD COLUMN`, new tables). Rebuilding a table must copy every row (see 0007, 0009).
- Always applied to staging first (`npm run deploy:staging` applies pending ones), then production by the release script.
- `/health/deep` reports the applied count; bump `EXPECTED_MIGRATIONS` in `apps/api/src/index.ts` with each new file
  (an end-to-end check fails if they differ).

## Rollback

| Layer | Command | Notes |
|---|---|---|
| API | `cd apps/api && npx wrangler rollback <version>` | previous version id is in `.release-log.jsonl`; instant |
| Website | `git revert <commit> && git push origin main` | or re-run the "Deploy website" workflow on an older commit |
| Database | `npx wrangler d1 time-travel restore cakeout --bookmark=<bookmark>` | loses everything after the bookmark — owner approval; see `docs/BACKUP.md` |
| Bot webhook | Admin page → "Botni serverga ulash" | re-registers webhook + commands |

## Monitoring

| What | Where | Who is told |
|---|---|---|
| API and website up | GitHub Actions "Uptime" every 15 min (`/health/deep` + cakeout.uz) | GitHub emails the repository owner; Telegram too if `ALERT_BOT_TOKEN` + `ALERT_CHAT_ID` repository secrets are set |
| Unexpected API errors | structured logs in Cloudflare → Workers → `cakeout-api` → Logs (7 days) | Telegram message to admins, at most one per 10 minutes |
| Fridges | locker watch (hourly cron): offline readers, doors not closed, temperature, uncollected orders | admins + that fridge's operators |
| Stock & freshness | hourly cron | suppliers |
| Money | admin → Finance / Balances | — |

The uptime workflow only runs once it is on `main` (GitHub runs scheduled workflows from the default branch).

## Recovery runbook

| Symptom | First checks | Fix |
|---|---|---|
| Site loads, shows "Couldn't load the catalog" | `/health/deep`; Cloudflare status | API down → roll back the API; DB error → see below |
| `/health/deep` 503, `db:false` | Cloudflare D1 status page | wait / contact Cloudflare; nothing to restore if D1 itself is down |
| `/health/deep` 503, migrations behind | release log | re-run migrations: `npx wrangler d1 migrations apply cakeout --remote` |
| A release broke something | release log | roll back API (and website); restore DB only for data damage |
| Bot silent | Admin → "Botni serverga ulash" | re-registers the webhook |
| Payments failing | Admin → Orders → payment events | provider/token issue; demo mode is a fallback only for testing |
| Fridge offline | operator page: last heartbeat, temperature | check power/internet at the fridge; refrigeration doesn't depend on the internet; staff open with the emergency button |

## Domain `api.cakeout.uz` (owner decision)

Today the API lives at `cakeout-api.cakeout-api.workers.dev`. A Worker can only use `api.cakeout.uz` if the
`cakeout.uz` DNS zone is on Cloudflare. Options:

1. **Move DNS to Cloudflare (recommended at launch, free):** add the site in Cloudflare, re-create the records
   (GitHub Pages A records + `www` CNAME), switch the nameservers at Eskiz to Cloudflare's, then add the Worker custom
   domain `api.cakeout.uz` and set the `API_URL` repository variable to it. This also allows website security headers.
2. **Keep the workers.dev address:** works today; the address is just less tidy.
