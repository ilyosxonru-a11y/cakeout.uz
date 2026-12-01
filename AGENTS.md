# Rules for AI assistants working on CakeOut

Two AI assistants work on this repository: **Claude** (Claude Code, on the owner's Mac) and **ChatGPT** (Codex,
through GitHub). Both follow this file. When anything here conflicts with a request, ask the owner first.

## 1. What CakeOut is

Take-out cakes, sweets and cookies from many regional suppliers, collected from refrigerated lockers and
kiosks across Uzbekistan (cakeout.uz). Customers order on the website or the Telegram Mini App, pay, and
open the fridge door with a QR code. Suppliers ("partners") and fridge owners have their own Telegram Mini Apps.
Read `docs/CakeOut-status.pdf` for the full picture: what's built, what's live, and the checklist of what's waiting.

## 2. Repository layout

```
apps/web/              website + Mini Apps (Next.js 16 static export, React 19, TypeScript)
  app/                 pages: / catalog product cart pay orders points partner owner admin locker providers
  components/          UI (VariantPicker, QrTicket, PartnerDashboard, AdminRefunds, AdminPilot, …)
  lib/i18n.ts          all texts: uz (Latin), ru, en — Uzbek Cyrillic is generated from uz (lib/translit.ts)
  lib/api.ts           API client; NEXT_PUBLIC_API_URL empty = demo mode on bundled sample data
apps/api/              server: Cloudflare Worker (Hono) + D1 (SQLite)
  src/index.ts         all routes
  src/*.ts             orders, sales, freshness, refunds, lowstock, pilot, owners, bookings, review, bot, money
  migrations/          0001…0011 — numbered SQL migrations, applied in order, never edited once live
  scripts/e2e*.mjs     end-to-end tests against a local server
  test/*.test.ts       unit tests (vitest)
.github/workflows/     deploy-pages.yml publishes the website
```

## 3. Git workflow (most important)

1. **Never commit directly to `main`.** `main` is what's live.
2. **One branch per task,** named by who works on it: `claude/<task>` or `codex/<task>`
   (e.g. `codex/landing-copy`, `claude/delivery-runs`).
3. **Start from the latest `main`** (`git pull` first). Keep branches short-lived; rebase or merge `main` in before
   opening a pull request.
4. **Open a pull request; the owner approves and merges.** Describe what changed and how it was tested.
5. **Don't work on the same files at the same time.** Check open pull requests and the area table below before
   starting. If you must touch another area, say so in the pull request.
6. Small, clear commits. Don't commit build output, `node_modules`, `.wrangler/`, `.dev.vars`, `.env`, or zips.

### Areas (the owner can change this table)

| Area | Files | Owner right now |
|---|---|---|
| Server, database, payments, bot, money | `apps/api/**` | Claude |
| Partner / owner / admin apps | `apps/web/app/{partner,owner,admin,locker}`, `components/Partner*`, `components/Admin*` | Claude |
| Customer pages, design, texts | `apps/web/app/{page.tsx,catalog,product,cart,pay,orders,points,providers}`, other components, `globals.css` | open — ask the owner |
| Translations | `apps/web/lib/i18n.ts` | shared — add keys, never rename or delete existing ones |

## 4. What goes live, and how

- **Website:** every merge to `main` that touches `apps/web/**` is built and published to cakeout.uz by GitHub
  Actions within ~1–2 minutes. Treat a merge as a release.
- **Server and database:** NOT automatic. Only the owner's Mac (Claude, with the owner's Cloudflare login) runs
  `wrangler d1 migrations apply --remote` and `wrangler deploy`, and only after the owner says yes.
  Codex: write the code and the migration, then say in the pull request that a server deploy / migration is needed.
- If web code depends on new API routes, the server must be deployed **before** the web change is merged.

## 5. Database migrations

- Only **one** pull request with a new migration at a time. Take the next number (`0012_…sql`, then `0013_…`)
  and mention it in the pull request title, so two migrations never share a number.
- Never edit a migration that is already live (0001–0011 are live). Fix things with a new migration.
- Prefer additive changes (`ALTER TABLE … ADD COLUMN`). Rebuilding a table must copy every existing row.

## 6. Secrets and accounts

- **No secrets in code, commits, issues, pull requests or chat.** Real values (bot token, payment tokens,
  `SESSION_SECRET`, `LOCKER_KEY`) live only in Cloudflare (`wrangler secret put`) and @BotFather.
- `apps/api/.dev.vars.example` holds fake local test values only; copy it to `.dev.vars` (ignored by git).
- Never put personal data (names, phones, Telegram ids, emails) in code or tests. Use made-up test users.

## 7. Product rules to keep

- **Every product is approved by CakeOut** before it's listed, cooked or loaded into a fridge.
- **Money is whole UZS integers; fees are basis points** (100 = 1%), frozen on each order. Each paid order splits
  into CakeOut fee + fridge-owner fee + supplier remainder (`order_splits`; refunds add negative rows).
- **Sale variants:** `whole`, `portion`, `kg` (kg is sold in 100 g units; stock for kg is in grams). Always show weight.
- **Fridge stock** (`point_stock`) is per fridge; expired loads (best-before) are hidden from sale.
- **Payments are in demo mode** (`DEMO_PAYMENTS = "1"`): the pay page approves instantly. Don't remove the real
  Telegram Payments path — it's used once merchant accounts exist.
- **Sample catalog:** 8 sample fridges and 5 sample bakeries (`is_demo = 1`) can be hidden by admins. Don't delete them.
- **Texts in three languages:** every user-facing string goes through `t("key")` with uz, ru and en in `lib/i18n.ts`.
  Telegram bot messages are uz + ru.
- Keep demo mode (no API URL) working: the site must still render on bundled data.

## 8. Before opening a pull request

```bash
# Server (apps/api)
npm install
npx tsc --noEmit
npx vitest run
cp .dev.vars.example .dev.vars                      # first time only
npx wrangler d1 migrations apply cakeout --local    # fresh local database (delete .wrangler/state to reset)
npx wrangler dev --port 8787 --ip 127.0.0.1         # in another terminal
node scripts/e2e.mjs                                # then each e2e-*.mjs; run e2e-pilot.mjs last

# Website (apps/web)
npm install
npx tsc --noEmit
NEXT_PUBLIC_API_URL=http://127.0.0.1:8787 npm run build   # build against the local server
```

All existing tests must pass. Add tests for new server behaviour (a new `scripts/e2e-<feature>.mjs` or unit test).
The local site must be opened on `localhost` (not 127.0.0.1) — the API only allows that origin locally.

## 9. Talking to the owner

The owner reads plain language, not code. In pull requests and messages: say what changed for customers,
partners or admins, how it was tested, and what (if anything) the owner must do — such as approve a server deploy.
