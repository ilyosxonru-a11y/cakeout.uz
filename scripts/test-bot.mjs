// Connects a separate test bot to the TEST site, so the customer and bakery apps can be tried inside Telegram.
// cakeout.uz and the live bot are not touched: a token of the live bot is refused.
//   1. Telegram: @BotFather → /newbot → a name ("CakeOut Test") and a free username that ends in "bot".
//   2. Terminal: npm run test-bot → paste the token from @BotFather (it is not shown while you paste).
// The token goes to Telegram and to the secrets of your own Cloudflare account, never into a file. Run it again for another bot or a new token.
import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), ".."), api = join(root, "apps/api"), tomlFile = join(api, "wrangler.toml");
const API = "https://cakeout-api-staging.cakeout-api.workers.dev";
const stop = (why) => { console.error(`\n✗ ${why}`); process.exit(1); };

/** Reads one line without showing it. */
function secret(question) {
  if (!process.stdin.isTTY) stop("Open the Terminal and run this command there.");
  return new Promise((done) => {
    process.stdin.setRawMode(true).setEncoding("utf8").resume(); // first this, then the question: what is pasted never shows
    process.stdout.write(question);
    let text = "";
    const read = (chunk) => {
      for (const ch of chunk.replace(/\x1b\[20[01]~/g, "")) {
        if (ch === "\r" || ch === "\n") { process.stdin.setRawMode(false).pause().off("data", read); process.stdout.write("\n"); done(text.trim()); return; }
        if (ch === "\x03") process.exit(1); // Ctrl+C
        text = ch === "\x7f" ? text.slice(0, -1) : text + ch;
      }
    };
    process.stdin.on("data", read);
  });
}
const wrangler = (args, input) => new Promise((done) => {
  const p = execFile(process.platform === "win32" ? "npx.cmd" : "npx", ["wrangler", ...args], { cwd: api, env: { ...process.env, CI: "1" } }, (err, out, errOut) => done({ ok: !err, out: out + errOut }));
  p.stdin.end(input);
});

const token = await secret("Token from @BotFather: ");
if (!/^\d{6,}:[\w-]{30,}$/.test(token)) stop("This doesn't look like a bot token. Copy the whole line from @BotFather.");
const ask = async (method) => (await (await fetch(`https://api.telegram.org/bot${token}/${method}`)).json()).result;
const me = await ask("getMe").catch(() => stop("Telegram can't be reached. Check the internet connection."));
if (!me?.username) stop("Telegram doesn't know this token. Copy it again from @BotFather.");

const toml = readFileSync(tomlFile, "utf8"), [live, staging] = toml.split("[env.staging.vars]"), name = /^BOT_USERNAME = "([^"]*)"/m;
if (me.username.toLowerCase() === name.exec(live)[1].toLowerCase()) stop(`@${me.username} is the live bot. Make a separate bot for tests.`);
const used = (await ask("getWebhookInfo"))?.url;
if (used && !used.startsWith(API)) stop(`@${me.username} already works for another service (${new URL(used).host}). Make a new bot for tests.`);

console.log(`\n@${me.username} is free to use. Connecting it to the test site, about two minutes…`);
const webhook = randomBytes(24).toString("hex");
const saved = await wrangler(["secret", "bulk", "--env", "staging"], JSON.stringify({ BOT_TOKEN: token, WEBHOOK_SECRET: webhook }));
if (!saved.ok) stop(`Cloudflare didn't take the token:\n${saved.out.replaceAll(token, "…").slice(-800)}`);
writeFileSync(tomlFile, `${live}[env.staging.vars]${staging.replace(name, `BOT_USERNAME = "${me.username}"`).replace(/^TEST_BOT_ID = "[^"]*"/m, `TEST_BOT_ID = "${me.id}"`)}`);
const code = await new Promise((done) => spawn(process.execPath, [join(root, "scripts/deploy-staging.mjs")], { stdio: "inherit" }).on("close", done));
if (code) stop("The test site wasn't updated. Run the command again.");

// The new token and secret reach every Cloudflare location within seconds.
let r;
for (let i = 0; i < 10 && !r?.ok; i++) {
  if (i) await new Promise((w) => setTimeout(w, 3000));
  r = await fetch(`${API}/tg/connect`, { method: "POST", headers: { "x-telegram-bot-api-secret-token": webhook } }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
}
if (!r?.ok) stop(`The bot isn't connected yet${r?.error ? ` (${r.error})` : ""}. Run the command again.`);
console.log(`\n✓ Done. Open https://t.me/${me.username} and press Start.`);
