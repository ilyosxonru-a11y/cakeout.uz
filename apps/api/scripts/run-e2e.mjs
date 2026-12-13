// One command for every end-to-end suite: fresh local database → start the local API → run suites in order → stop.
// Usage (from the repository root): npm run test:e2e        Env: PORT (default 8787), KEEP_DB=1 to reuse the database.
// Only touches the LOCAL database in apps/api/.wrangler/state — never staging or production.
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const api = join(dirname(fileURLToPath(import.meta.url)), "..");
const port = process.env.PORT ?? "8787";
const base = `http://127.0.0.1:${port}`;
const SUITES = ["e2e", "e2e-bookings", "e2e-owners", "e2e-review", "e2e-sales", "e2e-freshness", "e2e-refunds", "e2e-lowstock", "e2e-security", "e2e-datamodel", "e2e-accounts", "e2e-payments", "e2e-locker", "e2e-admin", "e2e-qa", "e2e-pilot"];
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const run = (args) => spawnSync(npx, args, { cwd: api, stdio: "inherit", env: { ...process.env, CI: "1" } });

if (!existsSync(join(api, ".dev.vars"))) copyFileSync(join(api, ".dev.vars.example"), join(api, ".dev.vars"));
if (!process.env.KEEP_DB) rmSync(join(api, ".wrangler", "state"), { recursive: true, force: true });
if (run(["wrangler", "d1", "migrations", "apply", "cakeout", "--local"]).status !== 0) process.exit(1);

const server = spawn(npx, ["wrangler", "dev", "--port", port, "--ip", "127.0.0.1"], { cwd: api, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, CI: "1" } });
let log = "";
server.stdout.on("data", (d) => { log += d; });
server.stderr.on("data", (d) => { log += d; });
const stop = () => { try { server.kill("SIGTERM"); } catch {} };
process.on("exit", stop);

let up = false;
for (let i = 0; i < 90 && !up; i++) {
  try { up = (await fetch(`${base}/health`)).ok; } catch { await new Promise((r) => setTimeout(r, 1000)); }
}
if (!up) { console.error("Local API didn't start:\n" + log.slice(-3000)); process.exit(1); }

let failed = 0;
for (const s of SUITES) {
  const r = spawnSync(process.execPath, [join(api, "scripts", `${s}.mjs`)], { cwd: api, encoding: "utf8", env: { ...process.env, API: base } });
  const out = (r.stdout ?? "") + (r.stderr ?? "");
  const passed = (out.match(/^✓/gm) ?? []).length;
  if (r.status === 0) console.log(`✓ ${s} — ${passed} checks`);
  else { failed++; console.log(`✗ ${s}\n${out.split("\n").filter((l) => !l.startsWith("✓")).join("\n")}`); }
}
stop();
console.log(failed ? `\n${failed} suite(s) FAILED` : `\nAll ${SUITES.length} end-to-end suites passed`);
process.exit(failed ? 1 : 0);
