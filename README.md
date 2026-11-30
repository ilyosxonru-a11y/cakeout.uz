# CakeOut (cakeout.uz)

Take-out cakes, sweets and handmade cookies from many regional suppliers, picked up at lockers and kiosks across Uzbekistan. One project for the website, Telegram channel/group, mini app and bots.

## Layout

```
apps/web/       website: Next.js, static export (Phase 0 demo, mock data)
  app/          pages: / , /catalog, /product/[id], /points, /cart
  components/   header, product card, point picker, map
  lib/data.ts   demo suppliers, products, pickup points (replaced by the API in Phase 1)
  lib/i18n.ts   Uzbek + Russian texts
  lib/store.tsx language, chosen pickup point, cart (saved in the browser)
apps/miniapp/   Telegram mini app (later; will reuse the web components)
apps/bot/       Telegram bot(s) + backend (later)
Dockerfile      builds the site and packs it into a Caddy image
Caddyfile       web server + automatic HTTPS
docker-compose.yml
.env.example    secrets template (copy to .env)
```

## Develop

Needs Node.js 20+.

```bash
cd apps/web
npm install
npm run dev        # http://localhost:3000, live reload
npm run build      # static site in apps/web/out
```

## Deploy

**Live now:** https://cakeout.uz, on GitHub Pages. Every push to `main` that touches `apps/web` redeploys automatically ([workflow](.github/workflows/deploy-pages.yml)).

DNS is at Eskiz (my.eskiz.uz → Domen → cakeout.uz → DNS yozuvlar):
- `cakeout.uz` A → 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153 (GitHub Pages)
- `www` CNAME → ilyosxonru-a11y.github.io.
- mail/ftp/webmail records are Eskiz defaults, left unchanged.

### Option A: just the website, free (fastest)
Connect the repo to Cloudflare Pages, Netlify or Vercel with root folder `apps/web`, build command `npm run build`, output folder `out`. Then point the cakeout.uz DNS at it.

### Option B: your own VPS (recommended once the bot exists)
The bot, mini app and website can all run on one server.

1. Get a VPS with Docker installed (Ubuntu).
2. Point DNS at the server: `A cakeout.uz → <server IP>` and `A www → <server IP>`.
3. On the server:
   ```bash
   git clone <this repo> cakeout && cd cakeout
   cp .env.example .env   # fill in later
   docker compose up -d --build
   ```
   Caddy gets the HTTPS certificate automatically.

To update: `git pull && docker compose up -d --build`.
