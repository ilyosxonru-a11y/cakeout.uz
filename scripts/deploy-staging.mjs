// Deploy the current working copy to STAGING only (never production):
//   1. API → Worker cakeout-api-staging (+ pending migrations on the cakeout-staging database)
//   2. Website built against the staging API → static Worker cakeout-staging (apps/web/wrangler.staging.jsonc)
// Usage: npm run deploy:staging            (needs `wrangler login`; Node 22+)
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const api = join(root, "apps/api"), web = join(root, "apps/web");
const STAGING_API = "https://cakeout-api-staging.cakeout-api.workers.dev";
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const step = (title, cmd, args, cwd, env = {}) => {
  console.log(`\n▶ ${title}`);
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit", env: { ...process.env, ...env } });
  if (r.status !== 0) { console.error(`✗ ${title} failed`); process.exit(1); }
};

step("Staging database migrations", npx, ["wrangler", "d1", "migrations", "apply", "cakeout-staging", "--env", "staging", "--remote"], api, { CI: "1" });
step("Staging API", npx, ["wrangler", "deploy", "--env", "staging"], api);
step("Website build (staging API)", npx, ["next", "build"], web, { NEXT_PUBLIC_API_URL: STAGING_API, BASE_PATH: "" });
// Static files only, with an explicit config (no framework auto-detection). Uses the API app's wrangler.
step("Staging website", join(api, "node_modules/.bin/wrangler"), ["deploy", "--config", "wrangler.staging.jsonc"], web);
console.log("\n✓ Staging updated: https://cakeout-staging.cakeout-api.workers.dev  ·  API " + STAGING_API);
