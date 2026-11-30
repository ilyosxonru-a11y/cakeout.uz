# CakeOut API (Cloudflare Worker + D1)

Backend for cakeout.uz: catalog, Telegram sign-in, orders, partner (provider) dashboard, admin approval, and the @CakeOutUzBot webhook (payments via Telegram Payments: Click / Payme / Uzum).

## Run locally

```bash
cd apps/api
npm install
cp .dev.vars.example .dev.vars      # fake secrets; TG_DRY_RUN=1 logs Telegram calls instead of sending
npm run db:migrate:local
npm run dev                         # http://127.0.0.1:8787
npm test                            # unit tests (Telegram signature checks, sessions)
node scripts/e2e.mjs                # end-to-end: login → order → payment → partner → ready
```

## Endpoints

| Method | Path | Who | What |
|---|---|---|---|
| GET | `/catalog` | anyone | regions, points, approved suppliers, active products |
| POST | `/auth/telegram` | anyone | Login Widget data → session token |
| POST | `/auth/webapp` | anyone | Mini App `initData` → session token |
| GET | `/me` | signed in | user (+ supplier if a partner) |
| POST/GET | `/orders` | signed in | create order (server-side prices) / my orders |
| POST | `/provider/apply` | signed in | partner application (pending) |
| GET/POST/PATCH | `/provider/products[/:id]` | approved partner | manage own menu |
| GET/PATCH | `/provider/orders[/:id]` | approved partner | own order lines, set accepted/ready/handed_over/rejected |
| GET/POST | `/admin/suppliers[/:id/approve\|reject\|pause]` | admin | review partners |
| POST | `/admin/setup-webhook` | admin | point the bot's webhook at this Worker |
| POST | `/tg/webhook` | Telegram | bot updates (checked with `WEBHOOK_SECRET`) |

Order flow: site `POST /orders` → opens `t.me/CakeOutUzBot?start=pay_<id>` → bot sends a UZS invoice → Telegram pre-checkout is verified against the stored total → payment marks the order **paid** → each partner gets a Telegram message with Accept / Reject / Ready → when all parts are ready the customer receives the 6-digit pickup code.

## Go live (one time)

1. Create a free Cloudflare account and log in: `npx wrangler login`
2. Create the database and copy the printed `database_id` into `wrangler.toml`:
   `npx wrangler d1 create cakeout`
3. Apply the schema + demo data: `npm run db:migrate:remote`
4. Set secrets (each command asks for the value — paste it yourself):
   ```bash
   npx wrangler secret put BOT_TOKEN        # from @BotFather
   npx wrangler secret put WEBHOOK_SECRET   # any long random string
   npx wrangler secret put SESSION_SECRET   # another long random string
   npx wrangler secret put ADMIN_TG_IDS     # your Telegram user id(s), comma-separated
   ```
5. Deploy: `npm run deploy` → note the URL (e.g. `https://cakeout-api.<account>.workers.dev`).
6. Sign in on the site as an admin and call `POST /admin/setup-webhook` (or ask Claude to) to connect the bot.

## Payments (after merchant setup)

In @BotFather → your bot → Payments, connect **Click** and **Payme** (each needs a merchant account). BotFather gives a provider token per system; save them with `npx wrangler secret put PAYMENT_TOKEN_CLICK` / `PAYMENT_TOKEN_PAYME`. Until a token exists, the bot tells the customer that method isn't connected yet and keeps the order.
