# CakeOut (cakeout.uz)

Take-out cakes, desserts and cookies from many bakeries, collected from refrigerated lockers and kiosks in
Uzbekistan. One platform: website, Telegram Mini Apps (customer, partner, fridge owner), Telegram bot and API.

- Live site: https://cakeout.uz · API: https://cakeout-api.cakeout-api.workers.dev
- Changing the customer app: [docs/CUSTOMER_APP.md](docs/CUSTOMER_APP.md) · Android: [apps/android/README.md](apps/android/README.md)
- Project status and checklist: [docs/CakeOut-status.pdf](docs/CakeOut-status.pdf)
- Technical audit: [docs/TECHNICAL_AUDIT.md](docs/TECHNICAL_AUDIT.md) · Decisions: [docs/ARCHITECTURE_DECISIONS.md](docs/ARCHITECTURE_DECISIONS.md)
- **Start here:** [docs/SYSTEM.md](docs/SYSTEM.md) (overview, all documents) · [docs/PILOT.md](docs/PILOT.md) (launch guide)
- Rules for AI assistants: [AGENTS.md](AGENTS.md) · Roadmap progress: [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md)

## Layout

```
apps/web/     website + Mini Apps — Next.js 16 static export, React 19, TypeScript
apps/api/     API — Cloudflare Worker (Hono) + D1 (SQLite), SQL migrations, tests
docs/         status PDF, audit, architecture decisions
.github/      website deploy (main) and pull-request checks
```

## Develop

Needs Node.js 22+ (`node -v`).

```bash
npm run setup          # installs both apps, creates apps/api/.dev.vars from the example
npm run check          # type checks + lint + unit tests for both apps
npm run test:e2e       # fresh local database, starts the API, runs every end-to-end suite
```

Run things by hand:

```bash
cd apps/api && npx wrangler dev --port 8787 --ip 127.0.0.1    # local API on a local D1 file
cd apps/web && NEXT_PUBLIC_API_URL=http://127.0.0.1:8787 npm run dev   # open http://localhost:3000
```

Without `NEXT_PUBLIC_API_URL` the website runs in demo mode on bundled sample data.

## Environments

| | Website | API | Database | Telegram |
|---|---|---|---|---|
| Local | localhost | `wrangler dev` | local D1 file | dry run (logged, not sent) |
| Staging | cakeout-staging.cakeout-api.workers.dev | cakeout-api-staging | `cakeout-staging` | its own test bot (`npm run test-bot`) |
| Production | cakeout.uz (GitHub Pages) | cakeout-api | `cakeout` | @CakeOutUzBot |

Deploys: merging to `main` publishes the website. The production API (`npm run deploy` in `apps/api`) and database
migrations are run only after the owner approves. Staging: `npm run deploy:staging` from the repository root.
