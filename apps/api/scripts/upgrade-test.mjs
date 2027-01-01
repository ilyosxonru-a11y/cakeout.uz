// Upgrade test: does everything people already have survive the move to this version?
//   1. Check out the version that is live (default: origin/main) into a temporary folder.
//   2. Start THAT version on an empty local database and let its own test suites fill it with real old-format data.
//   3. Apply this version's new migrations to that same database.
//   4. Compare every old table, row by row and column by column, then ask both APIs the same questions.
// Local only: never touches staging or production. Usage: npm run test:upgrade [-- <git ref>]
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { copyFileSync, cpSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const api = join(dirname(fileURLToPath(import.meta.url)), "..");
const repo = join(api, "../..");
const ref = process.argv[2] ?? "origin/main";
const PORT = "8797";
const BASE = `http://127.0.0.1:${PORT}`;
const tmp = mkdtempSync(join(tmpdir(), "cakeout-upgrade-"));
const oldApi = join(tmp, "apps/api");
const state = join(oldApi, ".wrangler/state");
const wrangler = join(api, "node_modules/.bin/wrangler");
const env = { ...process.env, CI: "1", API: BASE };
let failed = 0;
// On GitHub, show the reason on the run's page (not only inside the log).
const annotate = (m) => { if (process.env.GITHUB_ACTIONS) console.log(`::error title=Upgrade test::${String(m).replace(/\r?\n/g, " ").slice(0, 900)}`); };
const ok = (cond, msg, extra = "") => { console.log(`${cond ? "✓" : "✗"} ${msg}${cond ? "" : `  ${extra}`}`); if (!cond) { failed++; annotate(`${msg} ${extra}`); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let server = null;
async function start(cwd, args = []) {
  // Own process group, so stopping it also stops the worker runtime it spawns (the database file must be free).
  server = spawn(wrangler, ["dev", "--port", PORT, "--ip", "127.0.0.1", "--inspector-port", "0", ...args], { cwd, stdio: "ignore", env, detached: true });
  for (let i = 0; i < 240; i++) { try { if ((await fetch(`${BASE}/health`)).ok) return; } catch {} await sleep(250); }
  throw new Error(`API in ${cwd} didn't start`);
}
async function stop() {
  if (!server) return;
  try { process.kill(-server.pid, "SIGTERM"); } catch {}
  server = null;
  for (let i = 0; i < 20; i++) { try { await fetch(`${BASE}/health`); await sleep(500); } catch { return; } }
}
// Reads the local database file directly (read-only) — much faster than one wrangler process per query.
const query = (sql) => {
  const dir = join(state, "v3/d1/miniflare-D1DatabaseObject");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite");
  if (files.length !== 1) throw new Error(`expected one database file, found: ${files.join(", ")}`);
  const db = new DatabaseSync(join(dir, files[0]), { readOnly: true, timeout: 15000 });
  try { return db.prepare(sql).all(); } finally { db.close(); }
};
const call = async (method, path, token, body) => {
  const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

try {
  // ── 1 + 2. The old version, with old data ──
  console.log(`Old version: ${ref} (${execFileSync("git", ["rev-parse", "--short", ref], { cwd: repo, encoding: "utf8" }).trim()})`);
  const tar = execFileSync("git", ["archive", ref, "apps/api"], { cwd: repo, maxBuffer: 1 << 28 });
  execFileSync("tar", ["-x", "-f", "-", "-C", tmp], { input: tar });
  symlinkSync(join(api, "node_modules"), join(oldApi, "node_modules"));
  copyFileSync(join(oldApi, ".dev.vars.example"), join(oldApi, ".dev.vars"));
  const oldMigrations = readdirSync(join(oldApi, "migrations")).filter((f) => f.endsWith(".sql")).length;
  execFileSync(wrangler, ["d1", "migrations", "apply", "cakeout", "--local"], { cwd: oldApi, env, stdio: "ignore" });
  await start(oldApi);
  const suites = readdirSync(join(oldApi, "scripts")).filter((f) => /^e2e.*\.mjs$/.test(f)).sort((a, b) => (a === "e2e.mjs" ? -1 : b === "e2e.mjs" ? 1 : a === "e2e-pilot.mjs" ? 1 : b === "e2e-pilot.mjs" ? -1 : a.localeCompare(b)));
  for (const s of suites) spawnSync(process.execPath, [join(oldApi, "scripts", s)], { cwd: oldApi, env, stdio: "ignore" });

  // One paid and one collected order from a known customer, made by the old version.
  const cust = (await call("POST", "/auth/dev", null, { id: 9901, first_name: "Eski mijoz" })).data.token;
  const admin = (await call("POST", "/auth/dev", null, { id: 1001, first_name: "Admin" })).data.token;
  const mk = async (qty) => {
    const o = (await call("POST", "/orders", cust, { pointId: "frg-center", payMethod: "click", items: [{ productId: "choco-cookie", variant: "kg", qty }] })).data;
    const p = (await call("POST", `/orders/${o.id}/demo-pay`, cust)).data;
    return { id: o.id, qr: p.qr };
  };
  const waiting = await mk(2), collected = await mk(3);
  await call("POST", "/locker/scan", admin, { pointId: "frg-center", code: collected.qr });
  const unpaid = (await call("POST", "/orders", cust, { pointId: "frg-center", payMethod: "payme", items: [{ productId: "choco-cookie", variant: "kg", qty: 1 }] })).data;

  await stop(); // the database file can only be read while no server is using it
  const ownerIds = [...new Set(query("SELECT owner_tg_id id FROM suppliers WHERE owner_tg_id IS NOT NULL AND status = 'approved' UNION SELECT owner_tg_id FROM points WHERE owner_tg_id IS NOT NULL").map((r) => r.id))];
  await start(oldApi);
  const tokens = {};
  for (const id of ownerIds) tokens[id] = (await call("POST", "/auth/dev", null, { id, first_name: "x" })).data.token;
  const ask = async () => {
    const out = { balances: (await call("GET", "/admin/balances", admin)).data, report: (await call("GET", "/admin/report", admin)).data, settings: (await call("GET", "/admin/settings", admin)).data };
    for (const id of ownerIds) for (const p of ["/provider/earnings", "/provider/monthly", "/provider/bookings", "/owner/summary"]) out[`${id} ${p}`] = await call("GET", p, tokens[id]);
    return out;
  };
  const before = await ask();
  const oldOrders = (await call("GET", "/orders", cust)).data, oldStock = (await call("GET", "/stock")).data;
  await stop();

  const tables = query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name != 'd1_migrations' ORDER BY name").map((r) => r.name);
  const cols = {}, rows = {};
  for (const t of tables) {
    cols[t] = query(`SELECT name FROM pragma_table_info('${t}')`).map((c) => c.name);
    const list = cols[t].map((c) => (t === "photos" && c === "data" ? "hex(data) AS data" : `"${c}"`)).join(", ");
    rows[t] = query(`SELECT ${list} FROM "${t}"`).map((r) => JSON.stringify(r)).sort();
  }
  const total = Object.values(rows).reduce((a, r) => a + r.length, 0);
  console.log(`Old database: ${oldMigrations} migrations, ${tables.length} tables, ${total} rows\n`);

  // ── 3. Upgrade ──
  execFileSync(wrangler, ["d1", "migrations", "apply", "cakeout", "--local", "--persist-to", state], { cwd: api, env, stdio: "ignore" });
  const applied = query("SELECT COUNT(*) n FROM d1_migrations")[0].n;
  const files = readdirSync(join(api, "migrations")).filter((f) => f.endsWith(".sql")).length;
  ok(applied === files && files >= oldMigrations, `upgraded from ${oldMigrations} to ${files} migrations`, String(applied));

  // ── 4a. Every old row still there, unchanged ──
  for (const t of tables) {
    const list = cols[t].map((c) => (t === "photos" && c === "data" ? "hex(data) AS data" : `"${c}"`)).join(", ");
    let now = [];
    try { now = query(`SELECT ${list} FROM "${t}"`).map((r) => JSON.stringify(r)).sort(); } catch (e) { ok(false, `${t}: old columns still exist`, String(e).slice(0, 200)); continue; }
    const set = new Set(now);
    const lost = rows[t].filter((r) => !set.has(r));
    ok(lost.length === 0 && now.length >= rows[t].length, `${t}: all ${rows[t].length} rows kept exactly`, `${lost.length} changed or missing, e.g. ${lost[0]?.slice(0, 200)}`);
  }

  const missing = query("SELECT COUNT(*) n FROM points p WHERE p.cells > 0 AND (SELECT COUNT(*) FROM compartments c WHERE c.point_id = p.id) != p.cells")[0].n;
  ok(missing === 0, "every existing fridge got its compartments", String(missing));
  // Bakery app (0018)
  const codes = Object.fromEntries(query("SELECT id, load_code FROM points").map((p) => [p.id, p.load_code]));
  ok(Object.values(codes).every((c) => /^\d{6}$/.test(c ?? "")), "every existing fridge got a code for bakers", JSON.stringify(codes));
  ok(query("SELECT COUNT(*) n FROM order_suborders WHERE wait_alert = 0")[0].n === 0, "no late warnings about orders from before the upgrade");
  ok(query("SELECT COUNT(*) n FROM orders WHERE pickup_date IS NOT NULL AND due_date IS NOT pickup_date")[0].n === 0, "old orders keep the day they are for");
  const team = query("SELECT id AS bakery, owner_tg_id AS who FROM suppliers WHERE status = 'approved' AND owner_tg_id IS NOT NULL UNION SELECT r.supplier_id, r.tg_id FROM user_roles r JOIN suppliers s ON s.id = r.supplier_id WHERE r.role = 'supplier_staff' AND s.status = 'approved'");
  const openLines = query("SELECT i.supplier_id AS bakery, o.id, i.product_id, i.variant FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.status IN ('paid', 'preparing', 'ready') AND i.supplier_status != 'rejected'").filter((l) => team.some((t) => t.bakery === l.bakery));

  // ── 4b. The new version answers the same questions the same way ──
  // The new version runs from its own copy with the SAME secrets as the old one, as in a real release.
  const newApi = join(tmp, "new-api");
  for (const f of ["src", "migrations", "wrangler.toml", "package.json", "tsconfig.json"]) cpSync(join(api, f), join(newApi, f), { recursive: true });
  symlinkSync(join(api, "node_modules"), join(newApi, "node_modules"));
  copyFileSync(join(oldApi, ".dev.vars"), join(newApi, ".dev.vars"));
  await start(newApi, ["--persist-to", state]);
  const after = await ask();
  for (const k of ["balances", "report", "settings"]) ok(same(before[k], after[k]), `admin ${k} identical before and after`, `${JSON.stringify(before[k]).slice(0, 200)} → ${JSON.stringify(after[k]).slice(0, 200)}`);
  const diff = Object.keys(before).filter((k) => k.includes("/") && before[k].status === 200 && !same(before[k], after[k]));
  ok(diff.length === 0, `money, months, bookings and fridge income identical for all ${ownerIds.length} partners and fridge owners`, diff.slice(0, 3).map((k) => `${k}: ${JSON.stringify(before[k]).slice(0, 160)} → ${JSON.stringify(after[k]).slice(0, 160)}`).join(" | "));

  // What bakers had before is in the new bakery app, and an old order can be put behind a door.
  const stock = (await call("GET", "/stock")).data, id = (r) => `${r.point_id}|${r.product_id}|${r.variant}|${r.qty}|${r.best_before}`;
  ok(oldStock.length > 0 && oldStock.every((r) => stock.some((n) => id(n) === id(r))), `all ${oldStock.length} kinds of counted stock are still for sale`, JSON.stringify(oldStock.filter((r) => !stock.some((n) => id(n) === id(r)))).slice(0, 300));
  const homes = [];
  for (const t of team) homes.push({ ...t, token: tokens[t.who] ?? (await call("POST", "/auth/dev", null, { id: t.who, first_name: "x" })).data.token });
  for (const h of homes) Object.assign(h, await call("GET", "/provider/home", h.token));
  ok(homes.length > 0 && homes.every((h) => h.status === 200), `the bakery app opens for all ${homes.length} bakers and their staff`, JSON.stringify(homes.filter((h) => h.status !== 200)).slice(0, 300));
  const shown = (l) => homes.some((h) => h.bakery === l.bakery && [...(h.data.open ?? []), ...(h.data.done ?? [])].some((x) => x.id === l.id && x.product_id === l.product_id && x.variant === l.variant));
  ok(openLines.length > 0 && openLines.every(shown), `all ${openLines.length} open order lines are there`, JSON.stringify(openLines.filter((l) => !shown(l))).slice(0, 300));
  const baker = homes.find((h) => h.data?.open?.length), job = baker?.data.open[0];
  if (job?.supplier_status === "new") await call("PATCH", `/provider/orders/${job.id}`, baker.token, { status: "accepted" });
  const door = job && await call("POST", `/provider/fridges/${job.point_id}/open`, baker.token, { code: codes[job.point_id], orderId: job.id, productId: job.product_id, variant: job.variant });
  const closed = door && await call("POST", `/provider/items/${door.data?.id}/closed`, baker.token);
  ok(door?.status === 201 && closed.data?.ok === true, "an order from before the upgrade can be put behind a door", JSON.stringify([job, door, closed]).slice(0, 400));

  const now = (await call("GET", "/orders", cust)).data;
  ok(Array.isArray(now), "a customer signed in before the upgrade stays signed in");
  ok(oldOrders.every((o) => now.some((n) => n.id === o.id && n.total === o.total && n.status === o.status && n.items.length === o.items.length)), `their ${oldOrders.length} orders are all there with the same status, total and items`);
  const w = now.find((o) => o.id === waiting.id);
  ok(!!w?.qr && /^\d{6}$/.test(w.pickup_code ?? ""), "an order waiting for pickup still has a working code", JSON.stringify(w));
  const open = (await call("POST", "/locker/scan", admin, { pointId: "frg-center", code: w.qr })).data;
  ok(open?.open === true, "…and that code opens the fridge", JSON.stringify(open));
  ok((await call("POST", "/locker/scan", admin, { pointId: "frg-center", code: collected.qr })).data?.open === false, "an order collected before the upgrade can't be collected again");
  ok((await call("POST", `/orders/${unpaid.id}/demo-pay`, cust)).status === 200, "an order waiting for payment during the upgrade can still be paid");
  const pays = (await call("GET", `/admin/payments?order=${waiting.id}`, admin)).data;
  ok(pays.payments.length === 1, "orders paid before the upgrade have their payment record", JSON.stringify(pays).slice(0, 200));
  const refund = await call("POST", `/admin/orders/${collected.id}/refund`, admin, { all: true, reason: "Yangilanishdan keyingi sinov" });
  ok(refund.status === 200, "an old order can still be refunded", JSON.stringify(refund.data));
} catch (e) {
  failed++;
  console.error("✗ upgrade test crashed:", e);
  annotate(`crashed: ${e?.stack ?? e} ${e?.stderr ?? ""}`);
} finally {
  await stop();
  rmSync(tmp, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} FAILED` : "\nUpgrade keeps all data");
process.exit(failed ? 1 : 0);
