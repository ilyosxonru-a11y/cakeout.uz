// Deploy the current working copy to STAGING only (never production):
//   1. API → Worker cakeout-api-staging (+ pending migrations on the cakeout-staging database)
//   2. Website built against the staging API → static Worker cakeout-staging (apps/web/wrangler.staging.jsonc)
// Usage: npm run deploy:staging            (needs `wrangler login`; Node 22+)
import { execFile, execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const api = join(root, "apps/api"), web = join(root, "apps/web");
const STAGING_API = "https://cakeout-api-staging.cakeout-api.workers.dev";
// The site's links lead to the same bot as the API's: the test bot once `npm run test-bot` has connected one.
const BOT = /^BOT_USERNAME = "([^"]*)"/m.exec(readFileSync(join(api, "wrangler.toml"), "utf8").split("[env.staging.vars]")[1])[1];
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
// Each step's output is printed when it ends, so the two parallel lanes don't mix.
const step = (title, cmd, args, cwd, env = {}) => new Promise((done) => {
  const t0 = Date.now();
  execFile(cmd, args, { cwd, env: { ...process.env, ...env }, maxBuffer: 1 << 26 }, (err, out, errOut) => {
    console.log(`\n▶ ${title} (${Math.round((Date.now() - t0) / 1000)} s)\n${out}${err ? errOut : ""}`);
    if (err) { console.error(`✗ ${title} failed`); process.exit(1); }
    done();
  });
});

// Sample cakes and full fridges for testers (adds what is missing; never changes or deletes what is there).
const samples = join(tmpdir(), "cakeout-test-catalog.sql");
writeFileSync(samples, execFileSync(process.execPath, [join(api, "scripts/test-catalog.mjs")]));

// API lane (database first, then code) and website build don't depend on each other.
await Promise.all([
  step("Staging database migrations", npx, ["wrangler", "d1", "migrations", "apply", "cakeout-staging", "--env", "staging", "--remote"], api, { CI: "1" })
    .then(() => step("Staging sample catalog", npx, ["wrangler", "d1", "execute", "cakeout-staging", "--env", "staging", "--remote", "--yes", "--file", samples], api, { CI: "1" }))
    .then(() => step("Staging API", npx, ["wrangler", "deploy", "--env", "staging"], api)),
  step("Website build (staging API)", npx, ["next", "build"], web, { NEXT_PUBLIC_API_URL: STAGING_API, NEXT_PUBLIC_BOT_USERNAME: BOT, BASE_PATH: "" }),
]);
// Static files only, with an explicit config (no framework auto-detection). Uses the API app's wrangler.
await step("Staging website", join(api, "node_modules/.bin/wrangler"), ["deploy", "--config", "wrangler.staging.jsonc"], web);
console.log("\n✓ Staging updated: https://cakeout-staging.cakeout-api.workers.dev  ·  API " + STAGING_API);
