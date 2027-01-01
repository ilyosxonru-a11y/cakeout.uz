// One command for every end-to-end suite. Suites run in parallel groups; each group gets its own temporary copy of
// the API, its own fresh LOCAL database and its own port, so groups can't affect each other. Every suite always runs.
// Usage (repository root): npm run test:e2e        Env: PORT = first port (default 8787), GROUPS=1 to run one by one.
// While working on one area: npm run test:e2e -- e2e-bakery (only the suites you name).
// Never touches staging or production, nor the database you use for local development.
import { execFile, spawn } from "node:child_process";
import { cpSync, existsSync, copyFileSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const api = join(dirname(fileURLToPath(import.meta.url)), "..");
const wrangler = join(api, "node_modules/.bin/wrangler");
const firstPort = Number(process.env.PORT ?? 8787);
// Order matters inside a group: e2e expects an untouched sample catalog; e2e-pilot switches it off, so it goes last.
const PLAN = [
  ["e2e", "e2e-bookings", "e2e-owners", "e2e-accounts"],
  ["e2e-sales", "e2e-freshness", "e2e-refunds", "e2e-review"],
  ["e2e-security", "e2e-datamodel", "e2e-payments", "e2e-lowstock", "e2e-customer-app"],
  ["e2e-locker", "e2e-admin", "e2e-qa", "e2e-pilot"],
  ["e2e-bakery"], // the bakery app: loading doors, daily limits, selling from a door
  ["e2e-test-play"], // the staging site: full fridges, orders that move on by themselves
  ["e2e-test-bakery"], // the staging site: the sample bakery testers run from the bakery app
  ["e2e-live"], // the pilot's real settings: demo payments off
];
const VARS = { "e2e-live": ["--var", "DEMO_PAYMENTS:0"], "e2e-test-play": ["--var", "TEST_PLAY:1"], "e2e-test-bakery": ["--var", "TEST_PLAY:1"] }; // a suite with its own settings always gets its own API
const only = process.argv.slice(2);
const groups = only.length ? only.map((s) => [s]) : process.env.GROUPS === "1" ? [PLAN.flat().filter((s) => !VARS[s]), ...Object.keys(VARS).map((s) => [s])] : PLAN;
const onDisk = readdirSync(join(api, "scripts")).filter((f) => /^e2e.*\.mjs$/.test(f)).map((f) => f.replace(".mjs", ""));
const forgotten = onDisk.filter((s) => !PLAN.flat().includes(s));
const unknown = only.filter((s) => !onDisk.includes(s));
if (unknown.length) { console.error(`No such suite: ${unknown.join(", ")}`); process.exit(1); }
if (forgotten.length) { console.error(`Not in the plan (would never run): ${forgotten.join(", ")}`); process.exit(1); }

const servers = [], dirs = [];
const cleanup = () => {
  for (const s of servers) try { process.kill(-s.pid, "SIGTERM"); } catch {}
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
};
process.on("exit", cleanup);
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => process.exit(1));

async function runGroup(suites, i) {
  const dir = mkdtempSync(join(tmpdir(), "cakeout-e2e-"));
  dirs.push(dir);
  for (const f of ["src", "scripts", "migrations", "wrangler.toml", "package.json", "tsconfig.json", ".dev.vars.example"]) if (existsSync(join(api, f))) cpSync(join(api, f), join(dir, f), { recursive: true });
  copyFileSync(join(api, ".dev.vars.example"), join(dir, ".dev.vars"));
  symlinkSync(join(api, "node_modules"), join(dir, "node_modules"));
  const port = firstPort + i, base = `http://127.0.0.1:${port}`;
  const env = { ...process.env, CI: "1", API: base };
  await run(wrangler, ["d1", "migrations", "apply", "cakeout", "--local"], { cwd: dir, env, maxBuffer: 1 << 26 });
  // inspector-port 0 = any free port, so parallel servers don't fight over the default one.
  const server = spawn(wrangler, ["dev", "--port", String(port), "--ip", "127.0.0.1", "--inspector-port", "0", ...(VARS[suites[0]] ?? [])], { cwd: dir, stdio: ["ignore", "pipe", "pipe"], env, detached: true });
  servers.push(server);
  let log = "";
  server.stdout.on("data", (d) => { log += d; });
  server.stderr.on("data", (d) => { log += d; });
  let up = false;
  for (let n = 0; n < 180 && !up; n++) { try { up = (await fetch(`${base}/health`)).ok; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  if (!up) { console.log(`✗ API for group ${i + 1} didn't start\n${log.slice(-3000)}`); return { failed: suites.length, checks: 0 }; }
  let failed = 0, checks = 0;
  for (const s of suites) {
    const r = await run(process.execPath, [join(dir, "scripts", `${s}.mjs`)], { cwd: dir, env, maxBuffer: 1 << 26 }).catch((e) => ({ stdout: e.stdout ?? "", stderr: e.stderr ?? String(e), bad: true }));
    const out = r.stdout + r.stderr, passed = (out.match(/^✓/gm) ?? []).length;
    checks += passed;
    if (!r.bad) console.log(`✓ ${s} — ${passed} checks`);
    else { failed++; console.log(`✗ ${s}\n${out.split("\n").filter((l) => !l.startsWith("✓")).join("\n")}`); }
  }
  return { failed, checks };
}

const t0 = Date.now();
const results = await Promise.all(groups.map((g, i) => runGroup(g, i).catch((e) => { console.log(`✗ group ${i + 1} crashed: ${e.message}`); return { failed: g.length, checks: 0 }; })));
const failed = results.reduce((a, r) => a + r.failed, 0), checks = results.reduce((a, r) => a + r.checks, 0);
console.log(failed ? `\n${failed} suite(s) FAILED` : `\nAll ${groups.flat().length} end-to-end suites passed (${checks} checks, ${Math.round((Date.now() - t0) / 1000)} s)`);
process.exit(failed ? 1 : 0);
