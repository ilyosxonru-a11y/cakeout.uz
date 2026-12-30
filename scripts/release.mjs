// PRODUCTION release. Order: checks → restore point → database migrations → API → website (push main) → verify.
// Never runs without an explicit confirmation of the exact commit:
//   npm run release -- --confirm=<short commit>        (e.g. --confirm=8292a19)
// Preconditions: on main, clean working tree, same commit as origin/main is about to become.
// Everything it does is printed, with the rollback commands for each step (see docs/DEPLOYMENT.md).
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const api = join(root, "apps/api");
const PROD_API = "https://cakeout-api.cakeout-api.workers.dev";
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const sh = (cmd, args, cwd = root) => execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
const step = (title, cmd, args, cwd = root, env = {}) => {
  console.log(`\n▶ ${title}`);
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit", env: { ...process.env, ...env } });
  if (r.status !== 0) { console.error(`\n✗ ${title} failed — release stopped. Nothing after this step ran.`); process.exit(1); }
};
const stop = (msg) => { console.error(`✗ ${msg}`); process.exit(1); };

// 1. Preconditions
const head = sh("git", ["rev-parse", "--short", "HEAD"]);
const confirm = process.argv.find((a) => a.startsWith("--confirm="))?.split("=")[1];
if (confirm !== head) stop(`Confirm the exact commit you are releasing: npm run release -- --confirm=${head}`);
if (sh("git", ["branch", "--show-current"]) !== "main") stop("Release only from main.");
if (sh("git", ["status", "--porcelain"])) stop("Working tree has uncommitted changes.");
sh("git", ["fetch", "origin", "main"]);
try { sh("git", ["merge-base", "--is-ancestor", "origin/main", "HEAD"]); } catch { stop("main is behind origin/main — pull first."); }

// 2. Checks (same as CI)
step("Type checks, lint, unit tests", npm, ["run", "check"]);
step("End-to-end tests (local database)", npm, ["run", "test:e2e"]);
step("Upgrade test (old version's data → this version)", npm, ["run", "test:upgrade"]);
step("Website build", npm, ["run", "build:web"]);

// 3. Restore points before touching production
console.log("\n▶ Restore points");
const tt = JSON.parse(sh(npx, ["wrangler", "d1", "time-travel", "info", "cakeout", "--json"], api));
let prevVersion = null;
try { prevVersion = JSON.parse(sh(npx, ["wrangler", "deployments", "list", "--json"], api)).at(-1)?.versions?.[0]?.version_id ?? null; } catch {}
const record = { at: new Date().toISOString(), commit: head, dbBookmark: tt.bookmark, previousApiVersion: prevVersion };
appendFileSync(join(root, ".release-log.jsonl"), `${JSON.stringify(record)}\n`);
console.log(`  database bookmark: ${tt.bookmark}\n  previous API version: ${prevVersion ?? "unknown"}\n  (saved to .release-log.jsonl)`);

// 4. Database → API → website
step("Production database migrations", npx, ["wrangler", "d1", "migrations", "apply", "cakeout", "--remote"], api, { CI: "1" });
step("Production API", npx, ["wrangler", "deploy"], api);
console.log("\n▶ Verify API");
let healthy = false;
for (let i = 0; i < 12 && !healthy; i++) {
  try { const r = await fetch(`${PROD_API}/health/deep`); healthy = r.ok && (await r.json()).ok === true; } catch {}
  if (!healthy) await new Promise((r) => setTimeout(r, 5000));
}
if (!healthy) {
  console.error(`\n✗ /health/deep is not OK — website NOT published.\n  Roll back the API:  cd apps/api && npx wrangler rollback ${prevVersion ?? "<version>"}\n  Roll back the data (only if a migration broke it, owner approval): npx wrangler d1 time-travel restore cakeout --bookmark=${tt.bookmark}`);
  process.exit(1);
}
console.log("  ✓ API healthy");
step("Publish website (push main → GitHub Pages)", "git", ["push", "origin", "main"]);

console.log(`\n✓ Released ${head}. Website goes live in ~2 minutes (GitHub Actions).
Rollback if needed:
  API:      cd apps/api && npx wrangler rollback ${prevVersion ?? "<version>"}
  Website:  git revert <commit> && git push origin main
  Database: npx wrangler d1 time-travel restore cakeout --bookmark=${tt.bookmark}   (owner approval)`);
