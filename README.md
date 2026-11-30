# CakeOut (cakeout.uz)

Take-out cakes, sweets and handmade cookies. One project for the website, Telegram channel/group, mini app and bots.

## Layout

```
apps/web/       website (static "coming soon" page for now)
apps/miniapp/   Telegram mini app (later)
apps/bot/       Telegram bot(s) + backend (later)
Caddyfile       web server + automatic HTTPS
docker-compose.yml
.env.example    secrets template (copy to .env)
```

## Deploy

### Option A: just the website, free (fastest)
Upload `apps/web` to Cloudflare Pages, Netlify or Vercel (set the output/root folder to `apps/web`, no build command), then point the cakeout.uz DNS at it.

### Option B: your own VPS (recommended once the bot exists)
The bot, mini app and website can all run on one server.

1. Get a VPS with Docker installed (Ubuntu).
2. Point DNS at the server: `A cakeout.uz → <server IP>` and `A www → <server IP>`.
3. On the server:
   ```bash
   git clone <this repo> cakeout && cd cakeout
   cp .env.example .env   # fill in later
   docker compose up -d
   ```
   Caddy gets the HTTPS certificate automatically.

To update: `git pull && docker compose up -d`.

## Preview locally
```bash
python3 -m http.server 8080 -d apps/web
```
Then open http://localhost:8080
