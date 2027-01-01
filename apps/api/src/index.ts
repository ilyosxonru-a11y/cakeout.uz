// CakeOut API (Cloudflare Worker + D1).
import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { readSession, safeEqual, signSession, verifyInitData, verifyLoginWidget, type TgUser } from "./auth";
import { connectBot, handleUpdate } from "./bot";
import { isAdminId, isTestSite, json, testPlay, type Env, type UserRow } from "./env";
import { getFees, onPaid, setSupplierStatus, type SupplierStatus } from "./orders";
import { cleanPayout, maskPayout, validFees } from "./money";
import { availability, bookableDay, bookCells, nextDays, tashkentDay } from "./bookings";
import { claimOwner, ensureRent, ownerSummary, platformMonthly, supplierMonthly } from "./owners";
import { decideReview, MAX_PHOTO_BYTES, notifyReview, REVIEWED_FIELDS, saleCols, validateSale, validateSubmission, validPrice, type Submission } from "./review";
import { cancelDoor, closedDoor, fridge, fridgeOfItem, home, openDoor, sales, saveSettings, takeOut, warnUnanswered, wrongCode, type OpenRequest, type Settings } from "./bakery";
import { pickupDays, placeOrder, type NewOrder } from "./checkout";
import { stockRows, WAITING } from "./doors";
import { createPoint, createRegion, pilotStatus, renewLoadCode, setDemoCatalog, updatePoint, validatePoint, type PointInput } from "./pilot";
import { cleanLimits, levelOf, limitFor, lowStockList } from "./lowstock";
import { checkoutUrl, holdExpired, holdExpiresAt, methodStatus, providerFor, type Method } from "./providers";
import { paymentEvent } from "./payments";
import { financeReport, period } from "./finance";
import { pilotMetrics } from "./metrics";
import { ackCommand, alertOps, confirmCollected, emergencyOpen, ensureCompartments, EVENT_TYPES, handleEvent, lockerWatch, openForPickup, pendingCommands, startLoading, type EventType } from "./locker";
import { orderDetail, refundOrder, refundQueue, type RefundRequest } from "./refunds";
import { cleanConfig, readConfig, saveConfig, undoConfig } from "./appconfig";
import { pollLogin, startLogin } from "./applogin";
import { fillTestBakery, joinTestBakery, leaveTestBakery, playBakery, TEST_BAKERY } from "./testbakery";
import { playOrders, restockTestFridges } from "./testplay";
import { checkFreshness, MAX_SHELF_HOURS, sqlUtcIn, toSqlUtc } from "./freshness";
import { cancelOrder, hasFullDoor, openable, releaseOrphans, releaseStale, unitOf, VARIANTS, type SaleRow, type Variant } from "./sales";
import { blocked, checkCredential, claimIdemKey, createDevice, credentialFor, deviceFridge, finishIdemKey, hit, releaseCredential, issueCredential, pruneRateLimits, SCAN_FAIL_DAY_LIMIT, SCAN_FAIL_LIMIT, SCAN_FAIL_WINDOW, useCredential, validIdemKey } from "./security";
import { esc, sendMessage, tg } from "./telegram";
import { audit, auditWrites } from "./audit";
import { claimStaff } from "./staff";

type Vars = { user: UserRow };
const app = new Hono<{ Bindings: Env; Variables: Vars }>();

app.use("*", async (c, next) =>
  cors({
    // localhost only in local development (TG_DRY_RUN=1); production and the test site accept their own site only.
    origin: (o) => (o === c.env.SITE_ORIGIN || (c.env.TG_DRY_RUN === "1" && /^http:\/\/localhost(:\d+)?$/.test(o)) ? o : c.env.SITE_ORIGIN),
    allowHeaders: ["content-type", "authorization", "idempotency-key"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  })(c, next),
);

// Security headers on every API response: never sniff content types, never leak the referrer, never be framed.
app.use("*", async (c, next) => {
  await next();
  c.res.headers.set("x-content-type-options", "nosniff");
  c.res.headers.set("referrer-policy", "no-referrer");
  c.res.headers.set("x-frame-options", "DENY");
});

// Every write by admins, partners and fridge owners goes to the audit log (sensitive fields masked).
app.use("/admin/*", auditWrites("admin"));
app.use("/provider/*", auditWrites("supplier"));
app.use("/owner/*", auditWrites("owner"));

app.onError(async (err, c) => {
  console.error(JSON.stringify({ level: "error", method: c.req.method, path: c.req.path, message: String(err?.message ?? err), stack: String(err?.stack ?? "").slice(0, 2000) }));
  // Tell admins on Telegram — at most once every 10 minutes, so an outage doesn't flood them.
  try {
    if (await hit(c.env, "server-error-alert", 1, 600)) {
      for (const id of (c.env.ADMIN_TG_IDS ?? "").split(",").map((s) => Number(s.trim())).filter(Boolean))
        await sendMessage(c.env, id, `🚨 CakeOut API xato / ошибка: ${esc(c.req.method)} ${esc(c.req.path)}\n${esc(String(err?.message ?? err).slice(0, 300))}`);
    }
  } catch { /* never fail the error response because of the alert */ }
  return c.json({ error: "server_error" }, 500);
});

const bad = (c: Context, error: string, status: 400 | 401 | 403 | 404 | 409 | 429 = 400) => c.json({ error }, status);

// ── Auth middleware ──
async function loadUser(c: Context<{ Bindings: Env; Variables: Vars }>) {
  const token = c.req.header("authorization")?.replace(/^Bearer /, "");
  const id = await readSession(token, c.env.SESSION_SECRET);
  if (!id) return null;
  const u = await c.env.DB.prepare(`SELECT * FROM users WHERE tg_id = ?`).bind(id).first<UserRow>();
  // Accounts added to ADMIN_TG_IDS later get admin rights on their next request, no re-login needed.
  if (u && u.role !== "admin" && isAdminId(c.env, u.tg_id)) {
    await c.env.DB.prepare(`UPDATE users SET role = 'admin' WHERE tg_id = ?`).bind(u.tg_id).run();
    u.role = "admin";
  }
  return u;
}
const requireUser = (...roles: UserRow["role"][]) =>
  async (c: Context<{ Bindings: Env; Variables: Vars }>, next: () => Promise<void>) => {
    const u = await loadUser(c);
    if (!u) return bad(c, "unauthorized", 401);
    if (roles.length && !roles.includes(u.role)) return bad(c, "forbidden", 403);
    c.set("user", u);
    await next();
  };

/** Partner routes: the supplier's owner or staff (ownerOnly: money, products, settings, staff — owner only). */
const requireSupplier = (ownerOnly = false) =>
  async (c: Context<{ Bindings: Env; Variables: Vars }>, next: () => Promise<void>) => {
    const u = await loadUser(c);
    if (!u) return bad(c, "unauthorized", 401);
    const a = await supplierAccess(c.env, u.tg_id);
    if (!a) return bad(c, "not_a_supplier", 403);
    if (ownerOnly && !a.owner) return bad(c, "owner_only", 403);
    c.set("user", u);
    await next();
  };
const isSuperAdmin = (env: Env, tgId: number) => isAdminId(env, tgId);
/** Operator routes: admins, or anyone with a locker_operator role somewhere. Checked before reading the request. */
const requireOperator = () =>
  async (c: Context<{ Bindings: Env; Variables: Vars }>, next: () => Promise<void>) => {
    const u = await loadUser(c);
    if (!u) return bad(c, "unauthorized", 401);
    if (u.role !== "admin" && !(await c.env.DB.prepare(`SELECT 1 FROM user_roles WHERE tg_id = ? AND role = 'locker_operator'`).bind(u.tg_id).first())) return bad(c, "forbidden", 403);
    c.set("user", u);
    await next();
  };
/** Locker operators: for one fridge or all (point_id NULL). Admins count as operators everywhere. */
async function canOperate(env: Env, u: UserRow, pointId: string) {
  if (u.role === "admin") return true;
  return !!(await env.DB.prepare(`SELECT 1 FROM user_roles WHERE tg_id = ? AND role = 'locker_operator' AND (point_id IS NULL OR point_id = ?)`).bind(u.tg_id, pointId).first());
}

async function upsertAndIssue(c: Context<{ Bindings: Env; Variables: Vars }>, u: TgUser) {
  const admin = isAdminId(c.env, u.id);
  await c.env.DB.prepare(
    `INSERT INTO users (tg_id, first_name, last_name, username, photo_url, lang, role) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(tg_id) DO UPDATE SET first_name = excluded.first_name, last_name = excluded.last_name, username = excluded.username,
       photo_url = COALESCE(excluded.photo_url, users.photo_url), role = CASE WHEN ? THEN 'admin' ELSE users.role END`,
  ).bind(u.id, u.first_name, u.last_name ?? null, u.username ?? null, u.photo_url ?? null, u.language_code === "ru" ? "ru" : "uz", admin ? "admin" : "customer", admin ? 1 : 0).run();
  const user = await c.env.DB.prepare(`SELECT * FROM users WHERE tg_id = ?`).bind(u.id).first<UserRow>();
  return c.json({ token: await signSession(u.id, c.env.SESSION_SECRET), user });
}

app.get("/health", (c) => c.json({ ok: true }));
// Deep check for uptime monitoring: database reachable, schema up to date, environment.
const EXPECTED_MIGRATIONS = 18; // bump with every new migration (checked by e2e-admin)
app.get("/health/deep", async (c) => {
  const started = Date.now();
  try {
    const m = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM d1_migrations`).first<{ n: number }>().catch(() => null);
    const p = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM points WHERE active = 1`).first<{ n: number }>();
    const migrations = m?.n ?? null;
    const ok = !!p && (migrations === null || migrations >= EXPECTED_MIGRATIONS);
    c.header("cache-control", "no-store");
    return c.json({ ok, db: true, migrations, expectedMigrations: EXPECTED_MIGRATIONS, activePoints: p?.n ?? 0, demoPayments: c.env.DEMO_PAYMENTS === "1", ms: Date.now() - started }, ok ? 200 : 503);
  } catch {
    return c.json({ ok: false, db: false }, 503);
  }
});

// ── Public catalog ──
app.get("/catalog", async (c) => {
  const db = c.env.DB;
  const [regions, points, suppliers, products, ratings] = await Promise.all([
    // Public endpoint: name every column. Never SELECT * here — points also hold owner names, payout accounts and invite codes.
    db.prepare(`SELECT id, name FROM regions`).all(),
    db.prepare(`SELECT id, region_id, kind, name, address, lat, lng, hours, cells, is_demo FROM points WHERE active = 1`).all(),
    // A supplier is listed only once approved AND with a payout account connected.
    db.prepare(`SELECT id, name, regions, cutoff_hour, rating, orders_count, closed, days_off FROM suppliers WHERE status = 'approved' AND payout_method IS NOT NULL`).all(),
    db.prepare(`SELECT p.id, p.supplier_id, p.category, p.name, p.description, p.price, p.weight, p.preorder, p.photo, p.photos, p.composition, p.stock, p.active,
      p.sell_whole, p.sell_portion, p.portion_price, p.sell_kg, p.kg_price, p.shelf_hours, p.created_at FROM products p JOIN suppliers s ON s.id = p.supplier_id WHERE p.active = 1 AND p.review_status = 'approved' AND s.status = 'approved' AND s.payout_method IS NOT NULL`).all(),
    db.prepare(`SELECT product_id, ROUND(AVG(rating), 1) AS rating, COUNT(*) AS n FROM reviews GROUP BY product_id`).all<{ product_id: string; rating: number; n: number }>(),
  ]);
  const rated = new Map(ratings.results.map((r) => [r.product_id, r]));
  const L = (r: Record<string, unknown>, ...keys: string[]) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, json(r[k] as string, null)])) });
  c.header("cache-control", "public, max-age=60");
  return c.json({
    regions: regions.results.map((r) => L(r, "name")),
    points: points.results.map((r) => L(r, "name", "address")),
    suppliers: suppliers.results.map((r) => ({ ...L(r, "regions", "days_off"), closed: !!r.closed })),
    products: products.results.map((r) => ({ ...L(r, "name", "description", "composition", "photos"), preorder: !!r.preorder, rating: rated.get(r.id as string)?.rating ?? null, ratings: rated.get(r.id as string)?.n ?? 0 })),
  });
});

// ── Sign-in ──
// Failed logins per IP: 20 per 10 minutes, then wait. Successful logins aren't limited.
const ipOf = (c: Context<{ Bindings: Env; Variables: Vars }>) => c.req.header("cf-connecting-ip") ?? "local";
async function loginResult(c: Context<{ Bindings: Env; Variables: Vars }>, u: TgUser | null) {
  if (u) return upsertAndIssue(c, u);
  await hit(c.env, `login-fail:${ipOf(c)}`, 20, 600);
  return bad(c, "invalid_login", 401);
}
app.post("/auth/telegram", async (c) => {
  if (await blocked(c.env, `login-fail:${ipOf(c)}`, 20, 600)) return bad(c, "too_many_attempts", 429);
  return loginResult(c, await verifyLoginWidget(await c.req.json(), c.env.BOT_TOKEN));
});
app.post("/auth/webapp", async (c) => {
  if (await blocked(c.env, `login-fail:${ipOf(c)}`, 20, 600)) return bad(c, "too_many_attempts", 429);
  const { initData } = await c.req.json<{ initData: string }>();
  return loginResult(c, await verifyInitData(initData ?? "", c.env.BOT_TOKEN));
});
/** Local testing only: the Telegram widget can't run on localhost. On the test site it needs the DEV_LOGIN_KEY secret; never on production. */
app.post("/auth/dev", async (c) => {
  if (!isTestSite(c.env) || (c.env.TG_DRY_RUN !== "1" && !c.env.DEV_LOGIN_KEY)) return bad(c, "not_found", 404);
  // The test site is public: test logins there need the DEV_LOGIN_KEY secret (locally it isn't set, so it's open).
  if (c.env.DEV_LOGIN_KEY && !safeEqual(c.req.header("x-dev-key") ?? "", c.env.DEV_LOGIN_KEY)) return bad(c, "not_found", 404);
  const { id, first_name } = await c.req.json<{ id: number; first_name: string }>();
  return upsertAndIssue(c, { id, first_name: first_name ?? "Dev" });
});

// Android app: sign in through the bot (see applogin.ts).
app.post("/auth/app/start", async (c) => {
  if (!(await hit(c.env, `app-login:${ipOf(c)}`, 20, 600))) return bad(c, "too_many_attempts", 429);
  return c.json(await startLogin(c.env));
});
app.post("/auth/app/poll", async (c) => {
  const { poll } = await c.req.json<{ poll: string }>();
  if (!/^[0-9a-f]{48}$/.test(poll ?? "")) return bad(c, "bad_request");
  const r = await pollLogin(c.env, poll);
  c.header("cache-control", "no-store");
  if (!("tgId" in r)) return c.json({ state: r.state });
  const user = await c.env.DB.prepare(`SELECT * FROM users WHERE tg_id = ?`).bind(r.tgId).first<UserRow>();
  if (!user) return c.json({ state: "expired" });
  return c.json({ state: "ok", token: await signSession(r.tgId, c.env.SESSION_SECRET), user });
});
// Test builds only (staging and local): a made-up customer, so the app can be tried without a bot. Never on production.
const testGuests = (env: Env) => isTestSite(env) && env.TEST_GUESTS === "1";
app.post("/auth/guest", async (c) => {
  if (!testGuests(c.env)) return bad(c, "not_found", 404);
  if (!(await hit(c.env, `guest:${ipOf(c)}`, 20, 3600))) return bad(c, "too_many_attempts", 429);
  return upsertAndIssue(c, { id: 9_000_000_000_000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000_000), first_name: "Test mijoz" });
});

// ── Customer app settings (admins change them in Admin → App design; the app reads them on every start) ──
app.get("/app/config", async (c) => {
  c.header("cache-control", "no-store");
  return c.json({ config: (await readConfig(c.env)).config, testLogin: testGuests(c.env), telegram: !isTestSite(c.env) || !!c.env.BOT_TOKEN });
});
app.get("/admin/app-config", requireUser("admin"), async (c) => c.json(await readConfig(c.env)));
app.put("/admin/app-config", requireUser("admin"), async (c) => {
  const r = cleanConfig(await c.req.json().catch(() => null));
  if ("error" in r) return bad(c, r.error);
  await saveConfig(c.env, r.config);
  return c.json(await readConfig(c.env));
});
app.post("/admin/app-config/undo", requireUser("admin"), async (c) =>
  (await undoConfig(c.env)) ? c.json(await readConfig(c.env)) : bad(c, "nothing_to_undo", 409));

// Profile: phone (optional, Uzbek mobile format) and the language bot messages use.
app.put("/me", requireUser(), async (c) => {
  const b = await c.req.json<{ phone?: string | null; lang?: string }>();
  const phone = b.phone === undefined ? undefined : !b.phone ? null : b.phone.replace(/[^\d+]/g, "");
  if (phone && !/^\+998\d{9}$/.test(phone)) return bad(c, "bad_phone");
  if (b.lang !== undefined && !["uz", "ru"].includes(b.lang)) return bad(c, "bad_lang");
  const u = c.get("user");
  await c.env.DB.prepare(`UPDATE users SET phone = CASE WHEN ? THEN ? ELSE phone END, lang = COALESCE(?, lang) WHERE tg_id = ?`)
    .bind(phone !== undefined ? 1 : 0, phone ?? null, b.lang ?? null, u.tg_id).run();
  return c.json({ user: await c.env.DB.prepare(`SELECT * FROM users WHERE tg_id = ?`).bind(u.tg_id).first() });
});

app.get("/me", requireUser(), async (c) => {
  const u = c.get("user");
  const access = await supplierAccess(c.env, u.tg_id);
  const s = await c.env.DB.prepare(`SELECT * FROM suppliers WHERE ${access?.owner ? "id" : "owner_tg_id"} = ?`).bind(access?.owner ? access.sid : u.tg_id).first<Record<string, unknown>>();
  const owned = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM points WHERE owner_tg_id = ?`).bind(u.tg_id).first<{ n: number }>();
  const owner = owned?.n ? { points: owned.n } : null;
  const { results: roles } = await c.env.DB.prepare(`SELECT role, supplier_id, point_id FROM user_roles WHERE tg_id = ?`).bind(u.tg_id).all();
  const extra = { roles, superAdmin: isSuperAdmin(c.env, u.tg_id) };
  if (!s) {
    const staffRow = access ? await c.env.DB.prepare(`SELECT id, name, regions, status FROM suppliers WHERE id = ?`).bind(access.sid).first<{ id: string; name: string; regions: string; status: string }>() : null;
    const staffOf = staffRow ? { ...staffRow, regions: json<string[]>(staffRow.regions, []) } : null;
    return c.json({ user: u, supplier: null, owner, staffOf, ...extra });
  }
  const { payout_details, ...rest } = s; // never send full account numbers back
  return c.json({
    user: u,
    supplier: { ...rest, regions: json(s.regions as string, []), payout: maskPayout(s.payout_method as string | null, payout_details as string | null), payout_ready: !!s.payout_method },
    owner,
    ...extra,
  });
});

// ── Customer orders ──
app.post("/orders", requireUser(), async (c) => {
  const u = c.get("user");
  if (!(await hit(c.env, `orders:${u.tg_id}`, 20, 60))) return bad(c, "too_many_requests", 429);
  // Idempotency-Key: retries of the same checkout (double tap, flaky network) return the first order instead of a new one.
  const key = c.req.header("idempotency-key");
  if (key !== undefined && !validIdemKey(key)) return bad(c, "bad_idempotency_key");
  if (key) {
    const claim = await claimIdemKey(c.env, u.tg_id, key);
    if (claim === "in_progress") return bad(c, "order_in_progress", 409);
    if (claim !== "new") {
      const o = await c.env.DB.prepare(`SELECT id, total, pay_method FROM orders WHERE id = ? AND user_tg_id = ?`).bind(claim.orderId, u.tg_id).first<{ id: string; total: number; pay_method: string }>();
      if (o) return c.json({ ...payLinks(c.env, o.id, o.pay_method), id: o.id, total: o.total, replayed: true });
    }
  }
  const body = await c.req.json<NewOrder>();
  const r = await placeOrder(c.env, u.tg_id, body).catch(async (e) => { if (key) await finishIdemKey(c.env, u.tg_id, key, null); throw e; });
  if (key) await finishIdemKey(c.env, u.tg_id, key, "error" in r ? null : r.id);
  if ("error" in r) { const { status, ...why } = r; return c.json(why, status as 400 | 409); }
  return c.json({ ...r, holdExpiresAt: holdExpiresAt(new Date().toISOString().slice(0, 19).replace("T", " ")), ...payLinks(c.env, r.id, body.payMethod) }, 201);
});

const payLinks = (env: Env, id: string, method: string) => {
  // No provider for this method any more (e.g. demo switched off before its token was set): Telegram explains it to the customer.
  const provider = providerFor(env, method as Method) ?? "telegram";
  return { demo: provider === "simulated", provider, payUrl: checkoutUrl(env, provider, id, method as Method) };
};

// Which payment methods work right now (checkout only offers these).
app.get("/payments/methods", (c) => c.json(methodStatus(c.env)));

// Cart: on which days can these whole cakes be baked and collected? ?items=napoleon:1,medovik:2
app.get("/pickup-days", async (c) => {
  const items = (c.req.query("items") ?? "").split(",").filter(Boolean).slice(0, 30).map((x) => { const [productId, n] = x.split(":"); return { productId, qty: Math.max(1, Number.parseInt(n, 10) || 1) }; });
  if (!items.length) return bad(c, "empty_cart");
  c.header("cache-control", "no-store");
  return c.json(await pickupDays(c.env, items));
});

app.post("/orders/:id/cancel", requireUser(), async (c) => {
  const o = await c.env.DB.prepare(`SELECT user_tg_id FROM orders WHERE id = ?`).bind(c.req.param("id")).first<{ user_tg_id: number }>();
  if (!o || o.user_tg_id !== c.get("user").tg_id) return bad(c, "not_found", 404);
  return (await cancelOrder(c.env, c.req.param("id")!)) ? c.json({ ok: true }) : bad(c, "cannot_cancel", 409);
});

// Demo payment (DEMO_PAYMENTS=1 only): the pay page's button approves the order instantly,
// running the same steps as a real Telegram payment (splits, supplier + customer messages).
app.post("/orders/:id/demo-pay", requireUser(), async (c) => {
  if (c.env.DEMO_PAYMENTS !== "1") return bad(c, "demo_payments_off", 403);
  const id = c.req.param("id")!;
  const o = await c.env.DB.prepare(`SELECT user_tg_id, status, point_id, created_at FROM orders WHERE id = ?`).bind(id).first<{ user_tg_id: number; status: string; point_id: string; created_at: string }>();
  if (!o || o.user_tg_id !== c.get("user").tg_id) return bad(c, "not_found", 404);
  if (o.status !== "awaiting_payment") return bad(c, "not_awaiting_payment", 409);
  // Paying after the 30-minute hold would sell stock that may already be back on sale.
  if (holdExpired(o.created_at)) { await cancelOrder(c.env, id); return bad(c, "hold_expired", 409); }
  await c.env.DB.prepare(`UPDATE orders SET demo_paid = 1 WHERE id = ?`).bind(id).run();
  await onPaid(c.env, id, `demo_${id}`);
  const cred = await credentialFor(c.env, id, o.point_id);
  return c.json({ ok: true, qr: cred.qr, pin: cred.pin, expiresAt: cred.expiresAt });
});

// Test builds only: play the fridge door for your own order (open = scan the code, close = shut the door).
app.post("/orders/:id/demo-door", requireUser(), async (c) => {
  if (!testGuests(c.env) || c.env.DEMO_PAYMENTS !== "1") return bad(c, "not_found", 404);
  const id = c.req.param("id")!;
  const { action } = await c.req.json<{ action: "open" | "close" }>();
  const o = await c.env.DB.prepare(`SELECT user_tg_id, status, point_id FROM orders WHERE id = ?`).bind(id).first<{ user_tg_id: number; status: string; point_id: string }>();
  if (!o || o.user_tg_id !== c.get("user").tg_id) return bad(c, "not_found", 404);
  const by = `test:${o.user_tg_id}`;
  if (action === "open") {
    if (!openable(c.env, o.status, await hasFullDoor(c.env, id))) return bad(c, "not_ready", 409);
    if (!(await useCredential(c.env, id))) return bad(c, "already_collected", 409);
    const r = await openForPickup(c.env, id, o.point_id, by);
    if ("error" in r) { await releaseCredential(c.env, id); return bad(c, r.error, 409); }
    return c.json({ ok: true, cell: r.label });
  }
  const { results: open } = await c.env.DB.prepare(`SELECT compartment_id FROM locker_assignments WHERE order_id = ?1 AND status = 'opened' UNION SELECT compartment_id FROM door_items WHERE order_id = ?1 AND status = 'opened'`)
    .bind(id).all<{ compartment_id: string }>();
  if (!open.length) return bad(c, "door_not_open", 409);
  for (const d of open) await handleEvent(c.env, o.point_id, { type: "door_closed", compartmentId: d.compartment_id }, by);
  return c.json({ ok: true });
});

// Rate a collected order: one tap, counted for every product in it. Rating again replaces the customer's earlier rating.
app.post("/orders/:id/rating", requireUser(), async (c) => {
  const id = c.req.param("id")!, me = c.get("user").tg_id;
  const { rating } = await c.req.json<{ rating: number }>();
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return bad(c, "bad_rating");
  const o = await c.env.DB.prepare(`SELECT user_tg_id, status FROM orders WHERE id = ?`).bind(id).first<{ user_tg_id: number; status: string }>();
  if (!o || o.user_tg_id !== me) return bad(c, "not_found", 404);
  if (o.status !== "picked_up") return bad(c, "not_collected", 409);
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE orders SET rating = ? WHERE id = ?`).bind(rating, id),
    // Items that were refunded weren't received, so they aren't rated.
    c.env.DB.prepare(`INSERT INTO reviews (product_id, user_tg_id, order_id, rating) SELECT DISTINCT product_id, ?, ?, ? FROM order_items WHERE order_id = ? AND qty > refunded_qty
      ON CONFLICT(product_id, user_tg_id) DO UPDATE SET order_id = excluded.order_id, rating = excluded.rating, created_at = datetime('now')`).bind(me, id, rating, id),
  ]);
  return c.json({ ok: true, rating });
});

// Simulated failure (demo only): the provider "declines" — the order stays unpaid and can be retried within the hold.
app.post("/orders/:id/demo-fail", requireUser(), async (c) => {
  if (c.env.DEMO_PAYMENTS !== "1") return bad(c, "demo_payments_off", 403);
  const id = c.req.param("id")!;
  const o = await c.env.DB.prepare(`SELECT user_tg_id, status, total FROM orders WHERE id = ?`).bind(id).first<{ user_tg_id: number; status: string; total: number }>();
  if (!o || o.user_tg_id !== c.get("user").tg_id) return bad(c, "not_found", 404);
  if (o.status !== "awaiting_payment") return bad(c, "not_awaiting_payment", 409);
  await paymentEvent(c.env, { orderId: id, provider: "demo", type: "failed", amount: o.total, payload: { reason: "simulated_decline" } });
  return c.json({ ok: true, status: o.status });
});

app.get("/orders", requireUser(), async (c) => {
  const u = c.get("user");
  await playOrders(c.env, u.tg_id); // test site only
  const { results: orders } = await c.env.DB.prepare(`SELECT * FROM orders WHERE user_tg_id = ? ORDER BY created_at DESC LIMIT 50`).bind(u.tg_id).all<Record<string, unknown>>();
  const { results: items } = await c.env.DB.prepare(
    `SELECT i.* FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.user_tg_id = ?`,
  ).bind(u.tg_id).all<Record<string, unknown>>();
  // Which doors hold which order: one item per door (bakers), or one door for the whole order (operators).
  const { results: doors } = await c.env.DB.prepare(
    `SELECT d.order_id, c.label, d.status, d.product_id, d.variant, d.qty FROM door_items d JOIN compartments c ON c.id = d.compartment_id JOIN orders o ON o.id = d.order_id WHERE o.user_tg_id = ?1 AND d.status IN ('held', 'opened', 'collected')
     UNION ALL SELECT a.order_id, c.label, CASE a.status WHEN 'loaded' THEN 'held' ELSE a.status END, NULL, NULL, NULL FROM locker_assignments a JOIN compartments c ON c.id = a.compartment_id JOIN orders o ON o.id = a.order_id
     WHERE o.user_tg_id = ?1 AND a.status IN ('loaded', 'opened', 'collected') ORDER BY 2`,
  ).bind(u.tg_id).all<{ order_id: string; label: string; status: string; product_id: string | null }>();
  // The pickup code / QR is only revealed once it can actually open the refrigerator.
  return c.json(await Promise.all(orders.map(async (o) => {
    const mine = doors.filter((d) => d.order_id === o.id);
    const show = openable(c.env, o.status as string, mine.some((d) => d.product_id && d.status !== "collected"));
    const cred = show ? await credentialFor(c.env, o.id as string, o.point_id as string) : null;
    return {
      ...o,
      pickup_code: cred?.pin ?? null, // 6-digit PIN for the keypad (kept under the old field name for the apps)
      qr: cred?.qr ?? null,
      pickup_state: cred?.state ?? null, // active | used | expired
      hold_expires_at: o.status === "awaiting_payment" ? holdExpiresAt(o.created_at as string) : null,
      pickup_expires_at: cred?.expiresAt ?? null,
      ...(o.status === "awaiting_payment" ? { pay: payLinks(c.env, o.id as string, o.pay_method as string) } : {}),
      items: items.filter((i) => i.order_id === o.id).map((i) => ({ ...i, name: json(i.name as string, null) })),
      doors: o.status === "awaiting_payment" ? [] : mine.map(({ order_id, ...d }) => d),
    };
  })));
});

// ── Refrigerator stock: what customers see is left in each fridge ──
app.get("/stock", async (c) => {
  await releaseStale(c.env);
  c.header("cache-control", "no-store");
  return c.json(await stockRows(c.env, c.req.query("point")));
});

// ── Partner: load the refrigerator (set how many whole cakes / portions / grams are inside) ──
app.get("/provider/stock", requireSupplier(), async (c) => {
  const sid = await mySupplierId(c);
  if (!sid) return bad(c, "not_a_supplier", 403);
  const { results } = await c.env.DB.prepare(
    `SELECT st.point_id, st.product_id, st.variant, st.qty, st.updated_at, st.best_before, st.low_notified, (st.best_before IS NOT NULL AND st.best_before <= datetime('now')) AS expired FROM point_stock st JOIN products p ON p.id = st.product_id WHERE p.supplier_id = ? ORDER BY st.point_id`,
  ).bind(sid).all();
  return c.json(results);
});

app.put("/provider/stock", requireSupplier(), async (c) => {
  const sid = await mySupplierId(c);
  if (!sid) return bad(c, "not_a_supplier", 403);
  const b = await c.req.json<{ pointId: string; productId: string; variant: Variant; qty: number; bestBefore?: string | null }>();
  if (!VARIANTS.includes(b.variant) || !Number.isInteger(b.qty) || b.qty < 0 || b.qty > (b.variant === "kg" ? 200_000 : 500)) return bad(c, "bad_qty");
  const p = await c.env.DB.prepare(`SELECT p.*, s.regions FROM products p JOIN suppliers s ON s.id = p.supplier_id WHERE p.id = ? AND p.supplier_id = ?`)
    .bind(b.productId, sid).first<SaleRow & { review_status: string; regions: string; shelf_hours: number }>();
  if (!p) return bad(c, "not_found", 404);
  if (p.review_status !== "approved") return bad(c, "not_approved", 409); // nothing goes in the fridge before approval
  if (!unitOf(p, b.variant)) return bad(c, "variant_not_sold");
  const lim = await c.env.DB.prepare(`SELECT low_whole, low_portion, low_kg_g FROM suppliers WHERE id = ?`).bind(sid).first<{ low_whole: number; low_portion: number; low_kg_g: number }>();
  const pt = await c.env.DB.prepare(`SELECT region_id FROM points WHERE id = ? AND active = 1`).bind(b.pointId).first<{ region_id: string }>();
  if (!pt || !json<string[]>(p.regions, []).includes(pt.region_id)) return bad(c, "bad_point");
  // Best before: given by the partner (future, within the max shelf life), else keep a still-fresh
  // date, else start a new one from the product's shelf life.
  let bestBefore: string | null = null;
  if (b.qty > 0) {
    if (b.bestBefore) {
      bestBefore = toSqlUtc(b.bestBefore);
      if (!bestBefore || bestBefore <= sqlUtcIn(0) || bestBefore > sqlUtcIn(MAX_SHELF_HOURS)) return bad(c, "bad_best_before");
    } else {
      const cur = await c.env.DB.prepare(`SELECT best_before FROM point_stock WHERE point_id = ? AND product_id = ? AND variant = ? AND qty > 0 AND best_before > datetime('now')`)
        .bind(b.pointId, b.productId, b.variant).first<{ best_before: string }>();
      bestBefore = cur?.best_before ?? sqlUtcIn(p.shelf_hours || 48);
    }
  }
  // qty: pieces for whole/portion, grams for kg. A new date resets the reminders.
  await c.env.DB.prepare(
    `INSERT INTO point_stock (point_id, product_id, variant, qty, best_before, low_notified) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(point_id, product_id, variant) DO UPDATE SET qty = excluded.qty, best_before = excluded.best_before, low_notified = excluded.low_notified,
       expiry_notified = CASE WHEN point_stock.best_before IS excluded.best_before THEN point_stock.expiry_notified ELSE 0 END, updated_at = datetime('now')`,
  ).bind(b.pointId, b.productId, b.variant, b.qty, bestBefore, levelOf(b.qty, lim ? limitFor(lim, b.variant) : 0, b.variant)).run(); // the partner knows what they just set: no alert for it
  return c.json({ ok: true, bestBefore });
});

// ── Admin: refunds ──
app.get("/admin/refunds", requireUser("admin"), async (c) => {
  const { results: recent } = await c.env.DB.prepare(
    `SELECT r.id, r.order_id, r.amount, r.reason, r.method, r.restocked, r.created_at, u.first_name AS admin FROM refunds r LEFT JOIN users u ON u.tg_id = r.created_by ORDER BY r.id DESC LIMIT 50`,
  ).all();
  return c.json({ queue: await refundQueue(c.env), recent });
});
app.get("/admin/orders/:id", requireUser("admin"), async (c) => {
  const o = await orderDetail(c.env, c.req.param("id")!.trim().toUpperCase());
  return o ? c.json(o) : bad(c, "not_found", 404);
});
app.post("/admin/orders/:id/refund", requireUser("admin"), async (c) => {
  const r = await refundOrder(c.env, c.req.param("id")!, await c.req.json<RefundRequest>(), c.get("user").tg_id);
  return "error" in r ? bad(c, r.error, r.error === "not_found" ? 404 : 400) : c.json(r);
});

// Admin: run the freshness check now (it also runs every hour).
app.post("/admin/freshness/check", requireUser("admin"), async (c) => c.json(await checkFreshness(c.env)));

// Partner: when to warn about low stock (whole items, portions, grams).
app.get("/provider/low-stock", requireSupplier(), async (c) => {
  const sid = await mySupplierId(c);
  if (!sid) return bad(c, "not_a_supplier", 403);
  const r = await c.env.DB.prepare(`SELECT low_whole AS whole, low_portion AS portion, low_kg_g AS kgG FROM suppliers WHERE id = ?`).bind(sid).first();
  return c.json(r);
});
app.put("/provider/low-stock", requireSupplier(true), async (c) => {
  const sid = await mySupplierId(c);
  if (!sid) return bad(c, "not_a_supplier", 403);
  const l = cleanLimits(await c.req.json());
  if (!l) return bad(c, "bad_limits");
  await c.env.DB.prepare(`UPDATE suppliers SET low_whole = ?, low_portion = ?, low_kg_g = ? WHERE id = ?`).bind(l.whole, l.portion, l.kgG, sid).run();
  return c.json(l);
});
// Admin: fridges running low right now.
app.get("/admin/low-stock", requireUser("admin"), async (c) => c.json(await lowStockList(c.env)));

// ── Refrigerator QR reader: open the door for a valid, paid, not-yet-collected order ──
app.post("/locker/scan", async (c) => {
  const { pointId, code } = await c.req.json<{ pointId: string; code: string }>();
  // Door readers authenticate with their own id + key and may only open their own fridge; admins may use the simulator.
  const devicePoint = await deviceFridge(c.env, c.req.header("x-device-id"), c.req.header("x-locker-key"));
  if (devicePoint) {
    if (devicePoint !== pointId) return bad(c, "wrong_device", 403);
  } else {
    const u = await loadUser(c);
    if (!u || !(await canOperate(c.env, u, pointId))) return bad(c, "unauthorized", 401);
    c.set("user", u);
  }
  // Too many wrong codes at this fridge → lock the reader for a few minutes (stops PIN guessing).
  const failKey = `scan-fail:${pointId}`;
  // …and a daily cap, so slow guessing over hours can't add up (6-digit PIN = 1 in 1 000 000 per try).
  const dayKey = `scan-fail-day:${pointId}`;
  if (await blocked(c.env, failKey, SCAN_FAIL_LIMIT, SCAN_FAIL_WINDOW)) return c.json({ open: false, reason: "too_many_attempts" });
  if (await blocked(c.env, dayKey, SCAN_FAIL_DAY_LIMIT, 86400)) return c.json({ open: false, reason: "too_many_attempts_today" });
  const fail = async (reason: string, extra: Record<string, unknown> = {}) => {
    await hit(c.env, failKey, SCAN_FAIL_LIMIT, SCAN_FAIL_WINDOW);
    await hit(c.env, dayKey, SCAN_FAIL_DAY_LIMIT, 86400);
    // The moment a lock-out starts, tell staff: someone may be guessing codes at this fridge.
    if (await blocked(c.env, dayKey, SCAN_FAIL_DAY_LIMIT, 86400)) await alertOps(c.env, pointId, `🔒 ${pointId}: bugun juda ko'p noto'g'ri kod — o'quvchi ertagacha bloklandi / слишком много неверных кодов за день — считыватель заблокирован до завтра`);
    else if (await blocked(c.env, failKey, SCAN_FAIL_LIMIT, SCAN_FAIL_WINDOW)) await alertOps(c.env, pointId, `🔒 ${pointId}: ${SCAN_FAIL_LIMIT} ta noto'g'ri kod — o'quvchi 5 daqiqaga bloklandi / ${SCAN_FAIL_LIMIT} неверных кодов — блокировка на 5 минут`);
    return c.json({ open: false, reason, ...extra });
  };
  const chk = await checkCredential(c.env, pointId, code);
  if ("reason" in chk) return fail(chk.reason, chk.pointId ? { pointId: chk.pointId } : {});
  const o = await c.env.DB.prepare(`SELECT id, status, user_tg_id, cell FROM orders WHERE id = ?`).bind(chk.orderId)
    .first<{ id: string; status: string; user_tg_id: number; cell: string | null }>();
  if (!o) return fail("unknown_order");
  if (o.status === "picked_up") return c.json({ open: false, reason: "already_collected" });
  if (o.status === "refunded") return c.json({ open: false, reason: "refunded" });
  if (!openable(c.env, o.status, await hasFullDoor(c.env, o.id))) return c.json({ open: false, reason: o.status === "awaiting_payment" ? "not_paid" : "not_ready" });
  const by = devicePoint ? `device:${c.req.header("x-device-id")}` : `user:${c.get("user")?.tg_id}`;
  // Open every door this order is behind. The order is NOT collected yet: that needs the door-closed events.
  // Use the code first (single use, even under races), then open; if the compartment can't open, give the code back.
  if (!(await useCredential(c.env, o.id))) return c.json({ open: false, reason: "already_collected" });
  const opened = await openForPickup(c.env, o.id, pointId, by);
  if ("error" in opened) { await releaseCredential(c.env, o.id); return c.json({ open: false, reason: opened.error }); }
  await audit(c.env, devicePoint
    ? { actorType: "device", actorId: c.req.header("x-device-id"), action: "door.open", entity: "order", entityId: o.id, details: { pointId, compartment: opened.label } }
    : { actorType: "user", actorId: c.get("user")?.tg_id, action: "door.open", entity: "order", entityId: o.id, details: { pointId, compartment: opened.label, simulator: true } });
  const { results: items } = await c.env.DB.prepare(`SELECT product_id, variant, qty - refunded_qty AS qty, name, unit_weight_g FROM order_items WHERE order_id = ? AND qty > refunded_qty`).bind(o.id).all<Record<string, unknown>>();
  return c.json({ open: true, orderId: o.id, compartmentId: opened.compartmentId, cell: opened.label, commandId: opened.commandId, doors: opened.doors, items: items.map((i) => ({ ...i, name: json(i.name as string, null) })) });
});

// ── Roles: admins, locker operators, couriers (SUPER_ADMIN = ADMIN_TG_IDS secret) ──
const ROLE_NAMES = ["admin", "locker_operator", "courier"] as const;
app.get("/admin/roles", requireUser("admin"), async (c) => {
  const { results: admins } = await c.env.DB.prepare(`SELECT tg_id, first_name, username FROM users WHERE role = 'admin'`).all<{ tg_id: number; first_name: string; username: string | null }>();
  const { results: roles } = await c.env.DB.prepare(
    `SELECT r.tg_id, r.role, r.supplier_id, r.point_id, r.created_at, u.first_name, u.username FROM user_roles r JOIN users u ON u.tg_id = r.tg_id ORDER BY r.created_at DESC`,
  ).all();
  return c.json({ admins: admins.map((a) => ({ ...a, super: isSuperAdmin(c.env, a.tg_id) })), roles });
});
app.post("/admin/roles", requireUser("admin"), async (c) => {
  const b = await c.req.json<{ tgId: number; role: (typeof ROLE_NAMES)[number]; pointId?: string | null }>();
  if (!ROLE_NAMES.includes(b.role)) return bad(c, "bad_role");
  if (b.role === "admin" && !isSuperAdmin(c.env, c.get("user").tg_id)) return bad(c, "super_admin_only", 403); // checked first: don't reveal who exists
  if (!(await c.env.DB.prepare(`SELECT 1 FROM users WHERE tg_id = ?`).bind(b.tgId).first())) return bad(c, "user_not_found", 404); // they must sign in once first
  if (b.role === "admin") {
    await c.env.DB.prepare(`UPDATE users SET role = 'admin' WHERE tg_id = ?`).bind(b.tgId).run();
    return c.json({ ok: true });
  }
  if (b.pointId && !(await c.env.DB.prepare(`SELECT 1 FROM points WHERE id = ?`).bind(b.pointId).first())) return bad(c, "bad_point");
  const exists = await c.env.DB.prepare(`SELECT 1 FROM user_roles WHERE tg_id = ? AND role = ? AND point_id IS ?`).bind(b.tgId, b.role, b.pointId ?? null).first();
  if (!exists) await c.env.DB.prepare(`INSERT INTO user_roles (tg_id, role, point_id, granted_by) VALUES (?, ?, ?, ?)`).bind(b.tgId, b.role, b.pointId ?? null, c.get("user").tg_id).run();
  return c.json({ ok: true });
});
app.delete("/admin/roles", requireUser("admin"), async (c) => {
  const b = await c.req.json<{ tgId: number; role: (typeof ROLE_NAMES)[number]; pointId?: string | null }>();
  if (b.role === "admin") {
    if (!isSuperAdmin(c.env, c.get("user").tg_id)) return bad(c, "super_admin_only", 403);
    if (isSuperAdmin(c.env, b.tgId)) return bad(c, "cannot_demote_super_admin", 409);
    await c.env.DB.prepare(`UPDATE users SET role = CASE WHEN EXISTS (SELECT 1 FROM suppliers WHERE owner_tg_id = ?) THEN 'provider' ELSE 'customer' END WHERE tg_id = ?`).bind(b.tgId, b.tgId).run();
    return c.json({ ok: true });
  }
  await c.env.DB.prepare(`DELETE FROM user_roles WHERE tg_id = ? AND role = ? AND point_id IS ?`).bind(b.tgId, b.role, b.pointId ?? null).run();
  return c.json({ ok: true });
});

// ── Supplier staff: the owner invites employees who can handle orders and stock (not money or products) ──
app.post("/provider/staff/invites", requireSupplier(true), async (c) => {
  const sid = (await mySupplierId(c))!;
  const code = [...crypto.getRandomValues(new Uint8Array(9))].map((b) => b.toString(16).padStart(2, "0")).join("");
  await c.env.DB.prepare(`INSERT INTO staff_invites (code, supplier_id, created_by, expires_at) VALUES (?, ?, ?, datetime('now', '+7 days'))`).bind(code, sid, c.get("user").tg_id).run();
  return c.json({ code, link: `https://t.me/${c.env.BOT_USERNAME}?start=staff_${code}` }, 201);
});
app.post("/staff/claim", requireUser(), async (c) => {
  const r = await claimStaff(c.env, c.get("user").tg_id, (await c.req.json<{ code: string }>()).code ?? "");
  if ("error" in r) return bad(c, r.error, r.error === "invite_invalid" ? 404 : 409);
  await audit(c.env, { actorType: "user", actorId: c.get("user").tg_id, action: "staff.join", entity: "supplier", entityId: r.supplierId });
  return c.json({ ok: true, supplierId: r.supplierId });
});
app.get("/provider/staff", requireSupplier(true), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT r.tg_id, u.first_name, u.username, r.created_at FROM user_roles r JOIN users u ON u.tg_id = r.tg_id WHERE r.role = 'supplier_staff' AND r.supplier_id = ?${(await inSampleBakery(c)) ? " AND r.granted_by IS NOT NULL" : ""}`, // the sample bakery: not the other testers
  ).bind(await mySupplierId(c)).all();
  return c.json(results);
});
app.delete("/provider/staff/:tgId", requireSupplier(true), async (c) => {
  const r = await c.env.DB.prepare(`DELETE FROM user_roles WHERE role = 'supplier_staff' AND supplier_id = ? AND tg_id = ?`).bind(await mySupplierId(c), Number(c.req.param("tgId"))).run();
  return r.meta.changes ? c.json({ ok: true }) : bad(c, "not_found", 404);
});

// ── Supplier verification documents (private files: only the owner and admins can open them) ──
const DOC_KINDS = ["license", "sanitary", "certificate", "id", "other"];
const DOC_MAX_BYTES = 1_900_000; // D1 row limit is 2 MB
app.post("/provider/documents", requireSupplier(true), async (c) => {
  if (await inSampleBakery(c)) return bad(c, "sample_bakery", 403);
  const kind = c.req.query("kind") ?? "";
  if (!DOC_KINDS.includes(kind)) return bad(c, "bad_kind");
  const mime = (c.req.header("content-type") ?? "").split(";")[0];
  if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(mime)) return bad(c, "bad_file_type");
  const buf = await c.req.arrayBuffer();
  if (buf.byteLength < 500 || buf.byteLength > DOC_MAX_BYTES) return bad(c, "bad_file_size");
  const id = `doc_${[...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
  await c.env.DB.prepare(`INSERT INTO supplier_documents (id, supplier_id, kind, mime, bytes, data) VALUES (?, ?, ?, ?, ?, ?)`).bind(id, await mySupplierId(c), kind, mime, buf.byteLength, buf).run();
  return c.json({ id, status: "pending" }, 201);
});
app.get("/provider/documents", requireSupplier(true), async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT id, kind, mime, bytes, status, note, uploaded_at, reviewed_at FROM supplier_documents WHERE supplier_id = ? ORDER BY uploaded_at DESC`).bind(await mySupplierId(c)).all();
  return c.json(results);
});
app.get("/documents/:id/file", requireUser(), async (c) => {
  const d = await c.env.DB.prepare(`SELECT supplier_id, mime, data FROM supplier_documents WHERE id = ?`).bind(c.req.param("id")).first<{ supplier_id: string; mime: string; data: ArrayBuffer | number[] }>();
  if (!d) return bad(c, "not_found", 404);
  const u = c.get("user");
  const mine = (await supplierAccess(c.env, u.tg_id))?.owner && (await supplierAccess(c.env, u.tg_id))?.sid === d.supplier_id;
  if (u.role !== "admin" && !mine) return bad(c, "not_found", 404); // don't reveal that it exists
  const body = d.data instanceof ArrayBuffer ? d.data : new Uint8Array(d.data as number[]);
  return new Response(body, { headers: { "content-type": d.mime, "cache-control": "private, no-store" } });
});
app.get("/admin/documents", requireUser("admin"), async (c) => {
  const status = c.req.query("status");
  const { results } = await c.env.DB.prepare(
    `SELECT d.id, d.supplier_id, s.name AS supplier, d.kind, d.mime, d.bytes, d.status, d.note, d.uploaded_at, d.reviewed_at FROM supplier_documents d JOIN suppliers s ON s.id = d.supplier_id
     ${status ? "WHERE d.status = ?" : ""} ORDER BY d.uploaded_at DESC LIMIT 200`,
  ).bind(...(status ? [status] : [])).all();
  return c.json(results);
});
app.post("/admin/documents/:id/:action{approve|reject}", requireUser("admin"), async (c) => {
  const approve = c.req.param("action") === "approve";
  const { note } = await c.req.json<{ note?: string }>().catch(() => ({ note: undefined }));
  const r = await c.env.DB.prepare(`UPDATE supplier_documents SET status = ?, note = ?, reviewed_at = datetime('now') WHERE id = ?`)
    .bind(approve ? "approved" : "rejected", approve ? null : (note ?? "").slice(0, 300) || null, c.req.param("id")).run();
  return r.meta.changes ? c.json({ ok: true }) : bad(c, "not_found", 404);
});

// ── Admin: finance report (commission, fridge-owner shares, supplier payables) ──
app.get("/admin/metrics", requireUser("admin"), async (c) => {
  const p = period(c.req.query("from"), c.req.query("to"));
  if (!p) return bad(c, "bad_period");
  return c.json(await pilotMetrics(c.env, p.from, p.to));
});
app.get("/admin/finance", requireUser("admin"), async (c) => {
  const p = period(c.req.query("from"), c.req.query("to"));
  if (!p) return bad(c, "bad_period");
  return c.json(await financeReport(c.env, p.from, p.to));
});

// ── Admin: orders and customers ──
app.get("/admin/orders", requireUser("admin"), async (c) => {
  const status = c.req.query("status"), point = c.req.query("point"), q = (c.req.query("q") ?? "").trim();
  const where: string[] = [], args: (string | number)[] = [];
  if (status) { where.push("o.status = ?"); args.push(status); }
  if (point) { where.push("o.point_id = ?"); args.push(point); }
  if (q) { where.push("(o.id LIKE ? OR u.first_name LIKE ? OR u.username LIKE ? OR CAST(u.tg_id AS TEXT) = ?)"); args.push(`%${q.toUpperCase()}%`, `%${q}%`, `%${q}%`, q); }
  const { results } = await c.env.DB.prepare(
    `SELECT o.id, o.status, o.total, o.refunded_amount, o.point_id, o.pay_method, o.demo_paid, o.created_at, o.paid_at, o.picked_up_at, o.cell,
       u.tg_id, u.first_name, u.username, a.status AS locker, a.compartment_id, (SELECT GROUP_CONCAT(d.status) FROM door_items d WHERE d.order_id = o.id) AS doors
     FROM orders o JOIN users u ON u.tg_id = o.user_tg_id LEFT JOIN locker_assignments a ON a.order_id = o.id
     ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY o.created_at DESC LIMIT 200`,
  ).bind(...args).all();
  return c.json(results);
});
app.get("/admin/customers", requireUser("admin"), async (c) => {
  const q = (c.req.query("q") ?? "").trim();
  const { results } = await c.env.DB.prepare(
    `SELECT u.tg_id, u.first_name, u.last_name, u.username, u.phone, u.lang, u.role, u.created_at,
       COUNT(o.id) AS orders, COALESCE(SUM(CASE WHEN o.paid_at IS NOT NULL THEN o.total - o.refunded_amount END), 0) AS spent, MAX(o.created_at) AS last_order
     FROM users u LEFT JOIN orders o ON o.user_tg_id = u.tg_id
     ${q ? "WHERE u.first_name LIKE ? OR u.username LIKE ? OR u.phone LIKE ? OR CAST(u.tg_id AS TEXT) = ?" : ""}
     GROUP BY u.tg_id ORDER BY last_order DESC NULLS LAST, u.created_at DESC LIMIT 200`,
  ).bind(...(q ? [`%${q}%`, `%${q}%`, `%${q}%`, q] : [])).all();
  return c.json(results);
});

// ── Admin: audit log and payments ──
app.get("/admin/audit", requireUser("admin"), async (c) => {
  const entity = c.req.query("entity"), id = c.req.query("id");
  const where = [entity ? "entity = ?" : "", id ? "entity_id = ?" : ""].filter(Boolean);
  const { results } = await c.env.DB.prepare(`SELECT * FROM audit_log ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY id DESC LIMIT 300`)
    .bind(...[entity, id].filter((v): v is string => !!v)).all<Record<string, unknown>>();
  return c.json(results.map((r) => ({ ...r, details: json(r.details as string, null) })));
});
app.get("/admin/payments", requireUser("admin"), async (c) => {
  const order = c.req.query("order");
  const [{ results: payments }, { results: events }] = await Promise.all([
    c.env.DB.prepare(`SELECT * FROM payments ${order ? "WHERE order_id = ?" : ""} ORDER BY id DESC LIMIT 200`).bind(...(order ? [order] : [])).all(),
    c.env.DB.prepare(`SELECT id, order_id, payment_id, provider, type, amount, created_at FROM payment_events ${order ? "WHERE order_id = ?" : ""} ORDER BY id DESC LIMIT 300`).bind(...(order ? [order] : [])).all(),
  ]);
  return c.json({ payments, events });
});

// ── Smart locker: device events + commands, operator loading, overrides ──
/** Who is acting at this fridge: its own door reader (id + key), or a signed-in operator / admin (simulator, dashboard). */
async function lockerActor(c: Context<{ Bindings: Env; Variables: Vars }>, pointId: string): Promise<string | null> {
  const dp = await deviceFridge(c.env, c.req.header("x-device-id"), c.req.header("x-locker-key"));
  if (dp) return dp === pointId ? `device:${c.req.header("x-device-id")}` : null;
  const u = await loadUser(c);
  if (!u || !(await canOperate(c.env, u, pointId))) return null;
  c.set("user", u);
  return `user:${u.tg_id}`;
}
app.post("/locker/events", async (c) => {
  const b = await c.req.json<{ pointId: string; type: EventType; compartmentId?: string | null; value?: number | null }>();
  const by = await lockerActor(c, b.pointId ?? "");
  if (!by) return bad(c, "unauthorized", 401);
  if (!EVENT_TYPES.includes(b.type)) return bad(c, "bad_event");
  if (b.type === "temperature" && (typeof b.value !== "number" || !Number.isFinite(b.value) || b.value < -40 || b.value > 60)) return bad(c, "bad_value");
  if (b.compartmentId && !(await c.env.DB.prepare(`SELECT 1 FROM compartments WHERE id = ? AND point_id = ?`).bind(b.compartmentId, b.pointId).first())) return bad(c, "bad_compartment");
  return c.json({ ok: true, ...(await handleEvent(c.env, b.pointId, b, by)) });
});
app.get("/locker/commands", async (c) => {
  const pointId = c.req.query("pointId") ?? "";
  const by = await lockerActor(c, pointId);
  if (!by) return bad(c, "unauthorized", 401);
  return c.json(await pendingCommands(c.env, pointId));
});
app.post("/locker/commands/:id/ack", async (c) => {
  const b = await c.req.json<{ pointId: string; ok?: boolean }>();
  if (!(await lockerActor(c, b.pointId ?? ""))) return bad(c, "unauthorized", 401);
  return (await ackCommand(c.env, b.pointId, Number(c.req.param("id")), b.ok !== false)) ? c.json({ ok: true }) : bad(c, "not_found", 404);
});

// Operator dashboard for one fridge: health, compartments, orders waiting to be loaded.
app.get("/operator/points/:id", requireOperator(), async (c) => {
  const pointId = c.req.param("id")!;
  if (!(await canOperate(c.env, c.get("user"), pointId))) return bad(c, "forbidden", 403);
  const [p, comps, queue] = await Promise.all([
    c.env.DB.prepare(`SELECT id, name, cells, temp_min, temp_max, last_temp, last_temp_at, last_heartbeat_at, temp_alerted, offline_alerted,
      EXISTS (SELECT 1 FROM locker_devices d WHERE d.point_id = points.id AND d.active = 1) AS has_device FROM points WHERE id = ?`).bind(pointId).first<Record<string, unknown>>(),
    c.env.DB.prepare(`SELECT cm.id, cm.label, cm.size, cm.state, cm.door, COALESCE(a.order_id, d.order_id) AS order_id, a.status AS assignment, COALESCE(a.opened_at, d.opened_at) AS opened_at, d.status AS item, p.name AS item_name, s.name AS bakery, d.best_before
      FROM compartments cm LEFT JOIN locker_assignments a ON a.compartment_id = cm.id AND a.status IN ('loading', 'loaded', 'opened')
        LEFT JOIN door_items d ON d.compartment_id = cm.id AND d.status NOT IN ('collected', 'removed', 'cancelled') LEFT JOIN products p ON p.id = d.product_id LEFT JOIN suppliers s ON s.id = d.supplier_id
      WHERE cm.point_id = ? ORDER BY cm.label`).bind(pointId).all<Record<string, unknown>>(),
    c.env.DB.prepare(`SELECT o.id, o.status, o.paid_at, (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id AND i.qty > i.refunded_qty) AS lines,
      (SELECT GROUP_CONCAT(DISTINCT i.supplier_status) FROM order_items i WHERE i.order_id = o.id) AS supplier_statuses
      FROM orders o LEFT JOIN locker_assignments a ON a.order_id = o.id AND a.status != 'cancelled'
      WHERE o.point_id = ? AND o.status IN ('paid', 'preparing', 'ready') AND a.order_id IS NULL
        AND (NOT EXISTS (SELECT 1 FROM door_items d WHERE d.order_id = o.id) OR EXISTS (SELECT 1 FROM (${WAITING}) w WHERE w.order_id = o.id)) ORDER BY o.paid_at LIMIT 100`).bind(pointId).all(),
  ]);
  if (!p) return bad(c, "not_found", 404);
  return c.json({ point: { ...p, name: json(p.name as string, null) }, compartments: comps.results.map((r) => ({ ...r, item_name: json(r.item_name as string, null) })), queue: queue.results });
});
app.post("/operator/load", requireOperator(), async (c) => {
  const { orderId } = await c.req.json<{ orderId: string }>();
  const o = await c.env.DB.prepare(`SELECT point_id FROM orders WHERE id = ?`).bind(orderId ?? "").first<{ point_id: string }>();
  if (!o) return bad(c, "not_found", 404);
  if (!(await canOperate(c.env, c.get("user"), o.point_id))) return bad(c, "forbidden", 403);
  const r = await startLoading(c.env, orderId, `user:${c.get("user").tg_id}`);
  return "error" in r ? bad(c, r.error, r.error === "not_found" ? 404 : 409) : c.json(r);
});
app.post("/operator/orders/:id/collected", requireOperator(), async (c) => {
  const { reason } = await c.req.json<{ reason?: string }>().catch(() => ({ reason: undefined }));
  if (!reason || reason.trim().length < 3) return bad(c, "reason_required");
  const o = await c.env.DB.prepare(`SELECT point_id FROM orders WHERE id = ?`).bind(c.req.param("id")).first<{ point_id: string }>();
  if (!o) return bad(c, "not_found", 404);
  if (!(await canOperate(c.env, c.get("user"), o.point_id))) return bad(c, "forbidden", 403);
  return (await confirmCollected(c.env, c.req.param("id")!, c.get("user").tg_id, reason.trim())) ? c.json({ ok: true }) : bad(c, "not_opened", 409);
});
app.put("/operator/compartments/:id", requireOperator(), async (c) => {
  const { state } = await c.req.json<{ state: "free" | "out_of_service" }>();
  if (!["free", "out_of_service"].includes(state)) return bad(c, "bad_state");
  const cm = await c.env.DB.prepare(`SELECT point_id, state FROM compartments WHERE id = ?`).bind(c.req.param("id")).first<{ point_id: string; state: string }>();
  if (!cm) return bad(c, "not_found", 404);
  if (!(await canOperate(c.env, c.get("user"), cm.point_id))) return bad(c, "forbidden", 403);
  // In use = an order is being loaded, waiting, or being collected there. A refunded order's leftovers can be cleared.
  if (await c.env.DB.prepare(`SELECT 1 FROM locker_assignments WHERE compartment_id = ? AND status IN ('loading', 'loaded', 'opened')`).bind(c.req.param("id")).first()) return bad(c, "compartment_in_use", 409);
  // The same for a bakery's item that belongs to an order. An item for sale or waiting to be taken out counts as removed by staff.
  if (await c.env.DB.prepare(`SELECT 1 FROM door_items WHERE compartment_id = ? AND status IN ('loading', 'held', 'opened')`).bind(c.req.param("id")).first()) return bad(c, "compartment_in_use", 409);
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE door_items SET status = 'removed', done_at = datetime('now') WHERE compartment_id = ? AND status IN ('for_sale', 'take_out', 'removing')`).bind(c.req.param("id")),
    c.env.DB.prepare(`UPDATE compartments SET state = ?, updated_at = datetime('now') WHERE id = ?`).bind(state, c.req.param("id")),
  ]);
  await audit(c.env, { actorType: "user", actorId: c.get("user").tg_id, action: `locker.compartment_${state}`, entity: "compartment", entityId: c.req.param("id") });
  return c.json({ ok: true });
});
app.post("/admin/lockers/compartments/:id/open", requireUser("admin"), async (c) => {
  const { reason } = await c.req.json<{ reason?: string }>().catch(() => ({ reason: undefined }));
  if (!reason || reason.trim().length < 3) return bad(c, "reason_required");
  const id = await emergencyOpen(c.env, c.req.param("id")!, c.get("user").tg_id, reason.trim());
  return id ? c.json({ ok: true, commandId: id }) : bad(c, "not_found", 404);
});
// Run the locker watch now (it also runs hourly): offline readers, doors opened for pickup but never closed.
app.post("/admin/lockers/watch", requireUser("admin"), async (c) => c.json(await lockerWatch(c.env)));
app.put("/admin/points/:id/temperature", requireUser("admin"), async (c) => {
  const { min, max } = await c.req.json<{ min: number; max: number }>();
  if (![min, max].every((v) => typeof v === "number" && v >= -30 && v <= 30) || min >= max) return bad(c, "bad_range");
  const r = await c.env.DB.prepare(`UPDATE points SET temp_min = ?, temp_max = ? WHERE id = ?`).bind(min, max, c.req.param("id")).run();
  return r.meta.changes ? c.json({ ok: true }) : bad(c, "not_found", 404);
});

// ── Admin: door readers (one key per device) and pickup re-issue ──
app.get("/admin/lockers/devices", requireUser("admin"), async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT id, point_id, name, active, created_at, last_seen_at FROM locker_devices ORDER BY created_at DESC`).all();
  return c.json(results);
});
app.post("/admin/lockers/devices", requireUser("admin"), async (c) => {
  const b = await c.req.json<{ pointId: string; name: string }>();
  if (!(b.name ?? "").trim()) return bad(c, "name_required");
  if (!(await c.env.DB.prepare(`SELECT 1 FROM points WHERE id = ?`).bind(b.pointId ?? "").first())) return bad(c, "bad_point");
  return c.json(await createDevice(c.env, b.pointId, b.name), 201); // the key is returned once
});
app.delete("/admin/lockers/devices/:id", requireUser("admin"), async (c) => {
  const r = await c.env.DB.prepare(`UPDATE locker_devices SET active = 0 WHERE id = ?`).bind(c.req.param("id")).run();
  return r.meta.changes ? c.json({ ok: true }) : bad(c, "not_found", 404);
});
app.post("/admin/orders/:id/pickup/reissue", requireUser("admin"), async (c) => {
  const o = await c.env.DB.prepare(`SELECT id, point_id, status FROM orders WHERE id = ?`).bind(c.req.param("id")).first<{ id: string; point_id: string; status: string }>();
  if (!o) return bad(c, "not_found", 404);
  if (!openable(c.env, o.status, await hasFullDoor(c.env, o.id))) return bad(c, "not_collectable", 409);
  const n = await issueCredential(c.env, o.id, o.point_id);
  return c.json({ ok: true, expiresAt: n.expiresAt }); // the customer sees the new codes in My orders; old ones stop working
});


// ── Partners (providers) ──
app.post("/provider/apply", requireUser(), async (c) => {
  const u = c.get("user");
  const b = await c.req.json<{ name: string; phone?: string; about?: string; regions?: string[] }>();
  if (!b.name?.trim()) return bad(c, "name_required");
  const exists = await c.env.DB.prepare(`SELECT id FROM suppliers WHERE owner_tg_id = ?`).bind(u.tg_id).first();
  if (exists) return bad(c, "already_applied", 409);
  const id = `s-${u.tg_id}`;
  await c.env.DB.prepare(`INSERT INTO suppliers (id, owner_tg_id, name, phone, about, regions) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(id, u.tg_id, b.name.trim().slice(0, 80), b.phone ?? null, (b.about ?? "").slice(0, 500), JSON.stringify(b.regions ?? [])).run();
  for (const admin of (c.env.ADMIN_TG_IDS ?? "").split(",").map((s) => Number(s.trim())).filter(Boolean)) {
    await sendMessage(c.env, admin, `🧁 Yangi hamkor arizasi / Новая заявка партнёра\n<b>${esc(b.name)}</b>${u.username ? ` (@${esc(u.username)})` : ""}`, [[
      { text: "Ko'rish / Открыть", url: `${c.env.SITE_ORIGIN}/admin/` },
    ]]);
  }
  return c.json({ id, status: "pending" }, 201);
});

/** The supplier this user works for: as its owner, or as staff added by the owner. Approved suppliers only. */
async function supplierAccess(env: Env, tgId: number): Promise<{ sid: string; owner: boolean } | null> {
  const own = await env.DB.prepare(`SELECT id FROM suppliers WHERE owner_tg_id = ? AND status = 'approved'`).bind(tgId).first<{ id: string }>();
  if (own) return { sid: own.id, owner: true };
  const staff = await env.DB.prepare(
    `SELECT r.supplier_id AS id, s.is_demo, r.granted_by FROM user_roles r JOIN suppliers s ON s.id = r.supplier_id WHERE r.tg_id = ? AND r.role = 'supplier_staff' AND s.status = 'approved' LIMIT 1`,
  ).bind(tgId).first<{ id: string; is_demo: number; granted_by: number | null }>();
  // On the test site everyone in the sample bakery may try everything its owner can; who came by an invite link sees what staff see.
  return staff ? { sid: staff.id, owner: isTestSite(env) && !!staff.is_demo && !staff.granted_by } : null;
}
async function mySupplierId(c: Context<{ Bindings: Env; Variables: Vars }>) {
  return (await supplierAccess(c.env, c.get("user").tg_id))?.sid ?? null;
}
/** Test site: the sample bakery is shared by all testers, so nobody's documents or payout account belong there. */
const inSampleBakery = async (c: Context<{ Bindings: Env; Variables: Vars }>) => isTestSite(c.env) && (await mySupplierId(c)) === TEST_BAKERY;

// ── Partner overview: everything a supplier needs to check at a glance ──
app.get("/provider/overview", requireSupplier(), async (c) => {
  const sid = await mySupplierId(c);
  if (!sid) return bad(c, "not_a_supplier", 403);
  const db = c.env.DB;
  const today = tashkentDay();
  const [orders, products, bookings, money] = await Promise.all([
    db.prepare(`SELECT i.supplier_status AS s, COUNT(DISTINCT i.order_id) AS n FROM order_items i JOIN orders o ON o.id = i.order_id
                WHERE i.supplier_id = ? AND o.status IN ('paid', 'preparing', 'ready') GROUP BY i.supplier_status`).bind(sid).all<{ s: string; n: number }>(),
    db.prepare(`SELECT SUM(active) AS active, COUNT(*) AS total, SUM(CASE WHEN stock IS NOT NULL AND stock <= 2 AND active = 1 THEN 1 ELSE 0 END) AS low FROM products WHERE supplier_id = ?`).bind(sid).first<{ active: number; total: number; low: number }>(),
    db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(cells), 0) AS cells, MIN(day) AS next_day FROM bookings WHERE supplier_id = ? AND status = 'booked' AND day >= ?`).bind(sid, today).first<{ n: number; cells: number; next_day: string | null }>(),
    db.prepare(`SELECT COALESCE(SUM(CASE WHEN status = 'pending' THEN amount END), 0) AS pending, COALESCE(SUM(CASE WHEN status = 'paid_out' THEN amount END), 0) AS paid_out
                FROM order_splits WHERE party_type = 'supplier' AND party_id = ?`).bind(sid).first<{ pending: number; paid_out: number }>(),
  ]);
  const by = Object.fromEntries(orders.results.map((r) => [r.s, r.n]));
  return c.json({
    orders: { new: by.new ?? 0, accepted: by.accepted ?? 0, ready: by.ready ?? 0 },
    products: { active: products?.active ?? 0, total: products?.total ?? 0, lowStock: products?.low ?? 0 },
    bookings: { upcoming: bookings?.n ?? 0, cells: bookings?.cells ?? 0, nextDay: bookings?.next_day ?? null },
    // Staff see orders and stock, not money.
    money: (await supplierAccess(c.env, c.get("user").tg_id))?.owner ? { pending: money?.pending ?? 0, paidOut: money?.paid_out ?? 0 } : null,
  });
});

// ── Refrigerator bookings ──
async function myRegions(c: Context<{ Bindings: Env; Variables: Vars }>, sid: string) {
  const s = await c.env.DB.prepare(`SELECT regions FROM suppliers WHERE id = ?`).bind(sid).first<{ regions: string }>();
  return json<string[]>(s?.regions, []);
}

app.get("/provider/availability", requireSupplier(), async (c) => {
  const sid = await mySupplierId(c);
  if (!sid) return bad(c, "not_a_supplier", 403);
  const regions = await myRegions(c, sid);
  if (!regions.length) return c.json({ days: [], points: [] });
  const { results } = await c.env.DB.prepare(`SELECT id FROM points WHERE active = 1 AND region_id IN (${regions.map(() => "?").join(",")})`)
    .bind(...regions).all<{ id: string }>();
  const days = nextDays(Math.min(Number(c.req.query("days") ?? 14), 30));
  return c.json({ days, points: await availability(c.env, results.map((r) => r.id), days, sid) });
});

app.get("/provider/bookings", requireSupplier(), async (c) => {
  const sid = await mySupplierId(c);
  if (!sid) return bad(c, "not_a_supplier", 403);
  const { results } = await c.env.DB.prepare(
    `SELECT id, point_id, day, cells, note, status, created_at FROM bookings WHERE supplier_id = ? AND day >= ? ORDER BY day, id`,
  ).bind(sid, tashkentDay(Date.now(), -7)).all();
  return c.json(results);
});

app.post("/provider/bookings", requireSupplier(), async (c) => {
  const sid = await mySupplierId(c);
  if (!sid) return bad(c, "not_a_supplier", 403);
  const b = await c.req.json<{ pointId: string; day: string; cells: number; note?: string }>();
  if (!bookableDay(b.day)) return bad(c, "bad_day");
  if (!Number.isInteger(b.cells) || b.cells < 1 || b.cells > 50) return bad(c, "bad_cells");
  const point = await c.env.DB.prepare(`SELECT region_id FROM points WHERE id = ? AND active = 1`).bind(b.pointId).first<{ region_id: string }>();
  if (!point) return bad(c, "bad_point");
  if (!(await myRegions(c, sid)).includes(point.region_id)) return bad(c, "point_outside_your_regions", 403);
  const id = await bookCells(c.env, sid, b.pointId, b.day, b.cells, (b.note ?? "").slice(0, 200));
  return id ? c.json({ id }, 201) : bad(c, "not_enough_space", 409);
});

app.delete("/provider/bookings/:id", requireSupplier(), async (c) => {
  const sid = await mySupplierId(c);
  if (!sid) return bad(c, "not_a_supplier", 403);
  // Bookings can be cancelled until the day before.
  const r = await c.env.DB.prepare(`UPDATE bookings SET status = 'cancelled', cancelled_at = datetime('now') WHERE id = ? AND supplier_id = ? AND status = 'booked' AND day > ?`)
    .bind(Number(c.req.param("id")), sid, tashkentDay()).run();
  return r.meta.changes ? c.json({ ok: true }) : bad(c, "cannot_cancel", 409);
});

app.get("/provider/monthly", requireSupplier(true), async (c) => {
  const sid = await mySupplierId(c);
  if (!sid) return bad(c, "not_a_supplier", 403);
  return c.json(await supplierMonthly(c.env, sid));
});

// ── Refrigerator owners ──
app.post("/owner/claim", requireUser(), async (c) => {
  const { code } = await c.req.json<{ code: string }>();
  const u = c.get("user");
  const p = await claimOwner(c.env, code ?? "", { id: u.tg_id, first_name: u.first_name });
  return p ? c.json({ ok: true, point: p }) : bad(c, "bad_invite", 404);
});
app.get("/owner/summary", requireUser(), async (c) => {
  const r = await ownerSummary(c.env, c.get("user").tg_id, (await getFees(c.env)).pointOwnerBp);
  return r ? c.json(r) : bad(c, "not_an_owner", 403);
});
app.put("/owner/payout", requireUser(), async (c) => {
  const b = await c.req.json<{ method: string; details: Record<string, string> }>();
  const r = cleanPayout(b.method, b.details ?? {});
  if ("error" in r) return bad(c, r.error);
  const res = await c.env.DB.prepare(`UPDATE points SET owner_payout_method = ?, owner_payout_details = ? WHERE owner_tg_id = ?`)
    .bind(r.method, JSON.stringify(r.details), c.get("user").tg_id).run();
  return res.meta.changes ? c.json({ ok: true, payout: maskPayout(r.method, JSON.stringify(r.details)) }) : bad(c, "not_an_owner", 403);
});

// ── Payout account: every supplier connects their own before selling ──
app.put("/provider/payout", requireSupplier(true), async (c) => {
  if (await inSampleBakery(c)) return bad(c, "sample_bakery", 403);
  const sid = await mySupplierId(c);
  if (!sid) return bad(c, "not_a_supplier", 403);
  const b = await c.req.json<{ method: string; details: Record<string, string> }>();
  const r = cleanPayout(b.method, b.details ?? {});
  if ("error" in r) return bad(c, r.error);
  await c.env.DB.prepare(`UPDATE suppliers SET payout_method = ?, payout_details = ?, payout_updated_at = datetime('now') WHERE id = ?`)
    .bind(r.method, JSON.stringify(r.details), sid).run();
  return c.json({ ok: true, payout: maskPayout(r.method, JSON.stringify(r.details)) });
});

app.get("/provider/earnings", requireSupplier(true), async (c) => {
  const sid = await mySupplierId(c);
  if (!sid) return bad(c, "not_a_supplier", 403);
  const { results } = await c.env.DB.prepare(
    `SELECT status, SUM(amount) AS amount, COUNT(DISTINCT order_id) AS orders FROM order_splits WHERE party_type = 'supplier' AND party_id = ? GROUP BY status`,
  ).bind(sid).all<{ status: string; amount: number; orders: number }>();
  const fees = await getFees(c.env);
  return c.json({ fees, ...Object.fromEntries(results.map((r) => [r.status, { amount: r.amount, orders: r.orders }])) });
});

const productOut = (r: Record<string, unknown>) => ({
  ...r, name: json(r.name as string, null), description: json(r.description as string, null), composition: json(r.composition as string, null),
  photos: json<string[]>(r.photos as string, []), preorder: !!r.preorder, active: !!r.active,
  sell_whole: !!r.sell_whole, sell_portion: !!r.sell_portion, sell_kg: !!r.sell_kg,
});

app.get("/provider/products", requireSupplier(), async (c) => {
  const sid = await mySupplierId(c);
  if (!sid) return bad(c, "not_a_supplier", 403);
  const { results } = await c.env.DB.prepare(`SELECT p.*, (SELECT ROUND(AVG(rating), 1) FROM reviews WHERE product_id = p.id) AS rating, (SELECT COUNT(*) FROM reviews WHERE product_id = p.id) AS ratings FROM products p WHERE supplier_id = ? ORDER BY created_at DESC`).bind(sid).all<Record<string, unknown>>();
  return c.json(results.map(productOut));
});

// ── Photos: uploaded (already resized) by the Partner app, stored in D1, served publicly ──
app.post("/provider/photos", requireSupplier(true), async (c) => {
  const sid = await mySupplierId(c);
  if (!sid) return bad(c, "not_a_supplier", 403);
  const mime = (c.req.header("content-type") ?? "").split(";")[0];
  if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) return bad(c, "bad_image_type");
  const buf = await c.req.arrayBuffer();
  if (buf.byteLength < 1000 || buf.byteLength > MAX_PHOTO_BYTES) return bad(c, "bad_image_size");
  const id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
  await c.env.DB.prepare(`INSERT INTO photos (id, supplier_id, mime, bytes, data) VALUES (?, ?, ?, ?, ?)`).bind(id, sid, mime, buf.byteLength, buf).run();
  return c.json({ ref: `ph_${id}` }, 201);
});

app.get("/photo/:id{[a-z0-9]{16}}", async (c) => {
  const p = await c.env.DB.prepare(`SELECT mime, data FROM photos WHERE id = ?`).bind(c.req.param("id")).first<{ mime: string; data: ArrayBuffer | number[] }>();
  if (!p) return c.text("not found", 404);
  const body = p.data instanceof ArrayBuffer ? p.data : new Uint8Array(p.data as number[]);
  return new Response(body, { headers: { "content-type": p.mime, "cache-control": "public, max-age=31536000, immutable" } });
});

/** Photo refs must be this supplier's own uploads. */
async function ownPhotos(c: Context<{ Bindings: Env; Variables: Vars }>, sid: string, refs: string[]) {
  if (!refs.length) return true;
  const ids = refs.map((r) => r.replace(/^ph_/, ""));
  const r = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM photos WHERE supplier_id = ? AND id IN (${ids.map(() => "?").join(",")})`).bind(sid, ...ids).first<{ n: number }>();
  return r?.n === new Set(ids).size;
}

/** Whole cakes baked to order per day; empty = no limit. */
const validDailyLimit = (n: unknown) => n === undefined || n === null || (Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 500);

// New products always go to CakeOut for approval first; nothing is listed until approved.
app.post("/provider/products", requireSupplier(true), async (c) => {
  const sid = await mySupplierId(c);
  if (!sid) return bad(c, "not_a_supplier", 403);
  const p = await c.req.json<Submission>();
  const err = validateSubmission(p);
  if (err) return bad(c, err);
  if (!(await ownPhotos(c, sid, p.photos))) return bad(c, "bad_photos");
  if (!validDailyLimit(p.daily_limit)) return bad(c, "bad_daily_limit");
  const id = `${sid}-${crypto.randomUUID().slice(0, 8)}`;
  await c.env.DB.prepare(
    `INSERT INTO products (id, supplier_id, category, name, description, price, weight, preorder, photo, photos, composition, stock, active, review_status, submitted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', datetime('now'))`,
  ).bind(id, sid, p.category, JSON.stringify(p.name), JSON.stringify(p.description), p.price, p.weight ?? "", p.preorder ? 1 : 0,
    p.photos[0], JSON.stringify(p.photos), JSON.stringify(p.composition), p.stock ?? null, p.active === false ? 0 : 1).run();
  const sc = saleCols({ sell_whole: p.sell_whole ?? true, sell_portion: !!p.sell_portion, portion_price: p.portion_price ?? null, sell_kg: !!p.sell_kg, kg_price: p.kg_price ?? null, shelf_hours: p.shelf_hours ?? 48 });
  await c.env.DB.prepare(`UPDATE products SET sell_whole = ?, sell_portion = ?, portion_price = ?, sell_kg = ?, kg_price = ?, shelf_hours = ?, daily_limit = ? WHERE id = ?`)
    .bind(sc.sell_whole, sc.sell_portion, sc.portion_price, sc.sell_kg, sc.kg_price, sc.shelf_hours, p.daily_limit ?? null, id).run();
  await notifyReview(c.env, id, new URL(c.req.url).origin, false);
  return c.json({ id, review_status: "pending" }, 201);
});

// Price / stock / on-sale change instantly; changing what the product IS goes back to review.
app.patch("/provider/products/:id", requireSupplier(true), async (c) => {
  const sid = await mySupplierId(c);
  if (!sid) return bad(c, "not_a_supplier", 403);
  const id = c.req.param("id")!;
  const cur = await c.env.DB.prepare(`SELECT * FROM products WHERE id = ? AND supplier_id = ?`).bind(id, sid).first<Record<string, unknown>>();
  if (!cur) return bad(c, "not_found", 404);
  const p = await c.req.json<Partial<Submission>>();
  const before = productOut(cur) as unknown as Submission;
  if (!before.photos.length && cur.photo) before.photos = [cur.photo as string]; // products from before there could be several
  const merged: Submission = { ...before, ...p } as Submission;
  const changed = REVIEWED_FIELDS.filter((k) => p[k] !== undefined && JSON.stringify(p[k]) !== JSON.stringify((before as Record<string, unknown>)[k]));
  const err = changed.length ? validateSubmission(merged, before.photos) : p.price !== undefined && !validPrice(p.price) ? "bad_price" : null;
  if (err) return bad(c, err);
  const saleErr = validateSale(merged);
  if (saleErr) return bad(c, saleErr);
  if (p.photos && !(await ownPhotos(c, sid, p.photos.filter((x) => !before.photos.includes(x))))) return bad(c, "bad_photos");
  if (p.stock !== undefined && p.stock !== null && (!Number.isInteger(p.stock) || p.stock < 0)) return bad(c, "bad_stock");
  if (!validDailyLimit(p.daily_limit)) return bad(c, "bad_daily_limit");
  const cols: Record<string, unknown> = {
    category: p.category, name: p.name && JSON.stringify(p.name), description: p.description && JSON.stringify(p.description),
    price: p.price, weight: p.weight, preorder: p.preorder === undefined ? undefined : p.preorder ? 1 : 0,
    photos: p.photos && JSON.stringify(p.photos), photo: p.photos?.[0],
    composition: p.composition === undefined ? undefined : JSON.stringify(p.composition), stock: p.stock, active: p.active === undefined ? undefined : p.active ? 1 : 0, daily_limit: p.daily_limit,
    ...saleCols(p),
  };
  if (changed.length) Object.assign(cols, { review_status: "pending", review_note: null });
  const set = Object.entries(cols).filter(([, v]) => v !== undefined);
  if (!set.length) return bad(c, "nothing_to_update");
  await c.env.DB.prepare(`UPDATE products SET ${set.map(([k]) => `${k} = ?`).join(", ")}${changed.length ? ", submitted_at = datetime('now')" : ""}, updated_at = datetime('now') WHERE id = ? AND supplier_id = ?`)
    .bind(...set.map(([, v]) => v), id, sid).run();
  if (changed.length) await notifyReview(c.env, id, new URL(c.req.url).origin, true);
  return c.json({ ok: true, review_status: changed.length ? "pending" : cur.review_status });
});

// The supplier's suborders (its part of each paid order), newest first.
app.get("/provider/suborders", requireSupplier(), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT so.* FROM order_suborders so JOIN orders o ON o.id = so.order_id WHERE so.supplier_id = ? AND o.status != 'awaiting_payment' AND o.status != 'cancelled' ORDER BY so.created_at DESC LIMIT 200`,
  ).bind(await mySupplierId(c)).all();
  return c.json(results);
});

app.get("/provider/orders", requireSupplier(), async (c) => {
  const sid = await mySupplierId(c);
  if (!sid) return bad(c, "not_a_supplier", 403);
  const { results } = await c.env.DB.prepare(
    `SELECT o.id, o.status, o.created_at, o.pickup_date, o.point_id, i.product_id, i.variant, i.qty, i.refunded_qty, i.price, i.unit_weight_g, i.name, i.supplier_status FROM order_items i
     JOIN orders o ON o.id = i.order_id WHERE i.supplier_id = ? AND o.status != 'awaiting_payment' ORDER BY o.created_at DESC LIMIT 200`,
  ).bind(sid).all<Record<string, unknown>>();
  return c.json(results.map((r) => ({ ...r, name: json(r.name as string, null) })));
});

app.patch("/provider/orders/:id", requireSupplier(), async (c) => {
  const sid = await mySupplierId(c);
  if (!sid) return bad(c, "not_a_supplier", 403);
  const { status } = await c.req.json<{ status: SupplierStatus }>();
  if (!["accepted", "ready", "handed_over", "rejected"].includes(status)) return bad(c, "bad_status");
  return (await setSupplierStatus(c.env, c.req.param("id")!, sid, status)) ? c.json({ ok: true }) : bad(c, "not_found", 404);
});

// ── Bakery app: today's work, fridges and their doors, sales, settings (bakery.ts) ──
app.get("/provider/home", requireSupplier(), async (c) => {
  c.header("cache-control", "no-store");
  return c.json(await home(c.env, (await mySupplierId(c))!, c.get("user").tg_id));
});
app.get("/provider/fridges/:id", requireSupplier(), async (c) => {
  const f = await fridge(c.env, (await mySupplierId(c))!, c.req.param("id")!, c.get("user").tg_id);
  c.header("cache-control", "no-store");
  return f ? c.json(f) : bad(c, "not_found", 404);
});
// At the fridge. Every call that opens a door carries the code from that fridge's sticker.
const codeError = (c: Context, e: string) => bad(c, e, e === "too_many_attempts" ? 429 : 403);
app.post("/provider/fridges/:id/check", requireSupplier(), async (c) => {
  const e = await wrongCode(c.env, c.req.param("id")!, (await c.req.json<{ code: string }>()).code, c.get("user").tg_id);
  return e ? codeError(c, e) : c.json({ ok: true });
});
app.post("/provider/fridges/:id/open", requireSupplier(), async (c) => {
  const b = await c.req.json<OpenRequest & { code: string }>(), me = c.get("user").tg_id, point = c.req.param("id")!;
  const e = await wrongCode(c.env, point, b.code, me);
  if (e) return codeError(c, e);
  if (!VARIANTS.includes(b.variant)) return bad(c, "bad_variant");
  const r = await openDoor(c.env, { sid: (await mySupplierId(c))!, tgId: me }, point, b);
  return "error" in r ? c.json(r, r.error === "not_found" ? 404 : 409) : c.json(r, 201);
});
app.post("/provider/items/:id/closed", requireSupplier(), async (c) => {
  const r = await closedDoor(c.env, { sid: (await mySupplierId(c))!, tgId: c.get("user").tg_id }, Number(c.req.param("id")));
  return r.error ? bad(c, r.error, r.error === "not_found" ? 404 : 409) : c.json(r);
});
app.post("/provider/items/:id/cancel", requireSupplier(), async (c) =>
  (await cancelDoor(c.env, (await mySupplierId(c))!, Number(c.req.param("id")))) ? c.json({ ok: true }) : bad(c, "not_found", 404));
app.post("/provider/items/:id/take-out", requireSupplier(), async (c) => {
  const sid = (await mySupplierId(c))!, id = Number(c.req.param("id")), me = c.get("user").tg_id, point = await fridgeOfItem(c.env, sid, id);
  if (!point) return bad(c, "not_found", 404);
  const e = await wrongCode(c.env, point, (await c.req.json<{ code: string }>()).code, me);
  if (e) return codeError(c, e);
  const r = await takeOut(c.env, { sid, tgId: me }, id);
  return "error" in r ? bad(c, r.error, 409) : c.json(r);
});
app.patch("/provider/settings", requireSupplier(), async (c) => {
  const a = (await supplierAccess(c.env, c.get("user").tg_id))!;
  const e = await saveSettings(c.env, a.sid, a.owner, await c.req.json<Settings>());
  return e ? bad(c, e, e === "owner_only" ? 403 : 400) : c.json({ ok: true });
});
// Test site only: join (or leave) the sample bakery, and let its made-up customers act while the app is open.
app.post("/provider/test-bakery", requireUser(), async (c) => {
  if (!testGuests(c.env) || !testPlay(c.env)) return bad(c, "forbidden", 403);
  const leave = (await c.req.json<{ leave?: boolean }>().catch(() => ({ leave: false }))).leave;
  await (leave ? leaveTestBakery : joinTestBakery)(c.env, c.get("user").tg_id);
  return c.json({ ok: true });
});
app.post("/provider/play", requireSupplier(), async (c) =>
  testPlay(c.env) && (await mySupplierId(c)) === TEST_BAKERY ? c.json({ did: await playBakery(c.env) }) : bad(c, "not_found", 404));
app.get("/provider/sales", requireSupplier(true), async (c) => c.json(await sales(c.env, (await mySupplierId(c))!, Math.min(31, Math.max(7, Number(c.req.query("days")) || 7)))));

// ── Admin ──
// Run the "nobody accepted this order" check now (it also runs every 10 minutes, but not at night; ?night=1 = also at night).
app.post("/admin/orders/watch", requireUser("admin"), async (c) => c.json(await warnUnanswered(c.env, c.req.query("night") === "1")));
app.get("/admin/suppliers", requireUser("admin"), async (c) => {
  const status = c.req.query("status") ?? "pending";
  const { results } = await c.env.DB.prepare(`SELECT s.*, u.username FROM suppliers s LEFT JOIN users u ON u.tg_id = s.owner_tg_id WHERE s.status = ? ORDER BY s.created_at DESC`).bind(status).all();
  return c.json(results);
});

app.post("/admin/suppliers/:id/:action{approve|reject|pause}", requireUser("admin"), async (c) => {
  const { id, action } = c.req.param();
  const status = action === "approve" ? "approved" : action === "reject" ? "rejected" : "paused";
  const s = await c.env.DB.prepare(`SELECT owner_tg_id FROM suppliers WHERE id = ?`).bind(id).first<{ owner_tg_id: number | null }>();
  if (!s) return bad(c, "not_found", 404);
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE suppliers SET status = ? WHERE id = ?`).bind(status, id),
    ...(s.owner_tg_id && status === "approved" ? [c.env.DB.prepare(`UPDATE users SET role = 'provider' WHERE tg_id = ? AND role = 'customer'`).bind(s.owner_tg_id)] : []),
  ]);
  if (s.owner_tg_id) {
    const msg = status === "approved"
      ? `🎉 Arizangiz tasdiqlandi! Avval pul tushadigan hisobingizni ulang, so'ng menyuni qo'shing.\nЗаявка одобрена! Сначала подключите счёт для выплат, затем добавьте меню.`
      : `Arizangiz holati: ${status} / Статус заявки: ${status}`;
    await sendMessage(c.env, s.owner_tg_id, msg, status === "approved" ? [[{ text: "🧁 Hamkor ilovasi / Приложение партнёра", web_app: { url: `${c.env.SITE_ORIGIN}/partner/` } }]] : undefined);
    // An approved partner's bot menu button opens the Partner app directly.
    if (status === "approved")
      await tg(c.env, "setChatMenuButton", { chat_id: s.owner_tg_id, menu_button: { type: "web_app", text: "🧁 Hamkor", web_app: { url: `${c.env.SITE_ORIGIN}/partner/` } } });
  }
  return c.json({ ok: true, status });
});

// Fees (basis points: 100 = 1%). New rates apply to orders paid from now on.
app.get("/admin/settings", requireUser("admin"), async (c) => c.json(await getFees(c.env)));
app.put("/admin/settings", requireUser("admin"), async (c) => {
  const f = await c.req.json<{ platformBp: number; pointOwnerBp: number }>();
  const err = validFees(f);
  if (err) return bad(c, err);
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE settings SET value = ?, updated_at = datetime('now') WHERE key = 'fee_platform_bp'`).bind(String(f.platformBp)),
    c.env.DB.prepare(`UPDATE settings SET value = ?, updated_at = datetime('now') WHERE key = 'fee_point_owner_bp'`).bind(String(f.pointOwnerBp)),
  ]);
  return c.json({ ok: true, ...(await getFees(c.env)) });
});

// Refrigerator / kiosk owners per pickup point.
app.get("/admin/points", requireUser("admin"), async (c) => {
  await ensureRent(c.env);
  const { results } = await c.env.DB.prepare(`SELECT id, name, kind, cells, region_id, address, lat, lng, hours, active, is_demo, load_code, owner_name, owner_tg_id, owner_payout_method, owner_payout_details, contract_type, contract_fee_bp, rent_monthly, contract_start, owner_invite IS NOT NULL AS invite_open FROM points ORDER BY id`).all<Record<string, unknown>>();
  return c.json(results.map(({ owner_payout_details, ...p }) => ({
    ...p, name: json(p.name as string, null), address: json(p.address as string, null), owner_payout: maskPayout(p.owner_payout_method as string | null, owner_payout_details as string | null),
  })));
});
// ── Admin: pilot setup (real fridges, regions, sample catalog switch) ──
app.get("/admin/pilot", requireUser("admin"), async (c) => c.json(await pilotStatus(c.env)));
app.put("/admin/pilot", requireUser("admin"), async (c) => {
  const { demoCatalog } = await c.req.json<{ demoCatalog: boolean }>();
  if (typeof demoCatalog !== "boolean") return bad(c, "bad_value");
  await setDemoCatalog(c.env, demoCatalog);
  return c.json(await pilotStatus(c.env));
});
app.post("/admin/points", requireUser("admin"), async (c) => {
  const p = await c.req.json<PointInput>();
  const err = await validatePoint(c.env, p);
  if (err) return bad(c, err);
  const id = await createPoint(c.env, p);
  await ensureCompartments(c.env, id);
  return c.json({ id }, 201);
});
app.patch("/admin/points/:id", requireUser("admin"), async (c) => {
  const p = await c.req.json<PointInput>();
  const err = await validatePoint(c.env, p);
  if (err) return bad(c, err);
  if (!(await updatePoint(c.env, c.req.param("id")!, p))) return bad(c, "not_found", 404);
  await ensureCompartments(c.env, c.req.param("id")!);
  return c.json({ ok: true });
});
// The sticker on a fridge: bakers scan it to open its doors. A new code makes the old sticker useless.
app.post("/admin/points/:id/load-code", requireUser("admin"), async (c) => {
  const code = await renewLoadCode(c.env, c.req.param("id")!);
  return code ? c.json({ code }) : bad(c, "not_found", 404);
});
app.post("/admin/regions", requireUser("admin"), async (c) => {
  const r = await createRegion(c.env, (await c.req.json<{ name: { uz?: string; ru?: string; en?: string } }>()).name);
  return "error" in r ? bad(c, r.error) : c.json(r, 201);
});

app.put("/admin/points/:id/owner", requireUser("admin"), async (c) => {
  const b = await c.req.json<{ name: string; tgId?: number | null; method: string; details: Record<string, string> }>();
  if (!b.name?.trim()) return bad(c, "name_required");
  const r = cleanPayout(b.method, b.details ?? {});
  if ("error" in r) return bad(c, r.error);
  const res = await c.env.DB.prepare(`UPDATE points SET owner_name = ?, owner_tg_id = ?, owner_payout_method = ?, owner_payout_details = ? WHERE id = ?`)
    .bind(b.name.trim().slice(0, 120), b.tgId ?? null, r.method, JSON.stringify(r.details), c.req.param("id")).run();
  return res.meta.changes ? c.json({ ok: true }) : bad(c, "not_found", 404);
});

// Owner contract per point: monthly rent, or % of sales (own rate or the default).
app.put("/admin/points/:id/contract", requireUser("admin"), async (c) => {
  const b = await c.req.json<{ type: "percent" | "rent"; feeBp?: number | null; rentMonthly?: number | null; start?: string | null }>();
  if (!["percent", "rent"].includes(b.type)) return bad(c, "bad_contract");
  if (b.type === "rent" && (!Number.isInteger(b.rentMonthly) || (b.rentMonthly as number) <= 0)) return bad(c, "bad_rent");
  if (b.type === "percent" && b.feeBp != null && (!Number.isInteger(b.feeBp) || b.feeBp < 0 || b.feeBp > 3000)) return bad(c, "bad_fee");
  if (b.start && !/^\d{4}-\d{2}-\d{2}$/.test(b.start)) return bad(c, "bad_date");
  const r = await c.env.DB.prepare(`UPDATE points SET contract_type = ?, contract_fee_bp = ?, rent_monthly = ?, contract_start = ? WHERE id = ?`)
    .bind(b.type, b.type === "percent" ? b.feeBp ?? null : null, b.type === "rent" ? b.rentMonthly : null, b.start ?? tashkentDay(), c.req.param("id")).run();
  if (!r.meta.changes) return bad(c, "not_found", 404);
  await ensureRent(c.env);
  return c.json({ ok: true });
});
// One-time invite link: the owner opens it in Telegram and is linked to this refrigerator.
app.post("/admin/points/:id/invite", requireUser("admin"), async (c) => {
  const code = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
  const r = await c.env.DB.prepare(`UPDATE points SET owner_invite = ? WHERE id = ?`).bind(code, c.req.param("id")).run();
  return r.meta.changes ? c.json({ code, link: `https://t.me/${c.env.BOT_USERNAME}?start=own_${code}` }) : bad(c, "not_found", 404);
});
app.get("/admin/report", requireUser("admin"), async (c) => c.json(await platformMonthly(c.env)));

// Products waiting for approval (or recently decided), with photos and details.
app.get("/admin/products", requireUser("admin"), async (c) => {
  const status = c.req.query("status") ?? "pending";
  const { results } = await c.env.DB.prepare(
    `SELECT p.*, s.name AS supplier FROM products p JOIN suppliers s ON s.id = p.supplier_id WHERE p.review_status = ? ORDER BY p.submitted_at DESC LIMIT 100`,
  ).bind(status).all<Record<string, unknown>>();
  return c.json(results.map(productOut));
});
app.post("/admin/products/:id/:action{approve|reject}", requireUser("admin"), async (c) => {
  const { note } = await c.req.json<{ note?: string }>().catch(() => ({ note: "" }));
  const ok = await decideReview(c.env, c.req.param("id")!, c.req.param("action") === "approve", note ?? "");
  return ok ? c.json({ ok: true }) : bad(c, "not_pending", 409);
});

// Refrigerator capacity and all upcoming bookings.
app.put("/admin/points/:id/capacity", requireUser("admin"), async (c) => {
  const { cells } = await c.req.json<{ cells: number }>();
  if (!Number.isInteger(cells) || cells < 0 || cells > 500) return bad(c, "bad_cells");
  const r = await c.env.DB.prepare(`UPDATE points SET cells = ? WHERE id = ?`).bind(cells, c.req.param("id")).run();
  if (r.meta.changes) await ensureCompartments(c.env, c.req.param("id")!);
  return r.meta.changes ? c.json({ ok: true }) : bad(c, "not_found", 404);
});
app.get("/admin/bookings", requireUser("admin"), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT b.id, b.point_id, b.day, b.cells, b.note, s.name AS supplier FROM bookings b JOIN suppliers s ON s.id = b.supplier_id
     WHERE b.status = 'booked' AND b.day >= ? ORDER BY b.day, b.point_id`,
  ).bind(tashkentDay()).all();
  return c.json(results);
});

// What CakeOut owes each party (pending), and what was already paid out.
app.get("/admin/balances", requireUser("admin"), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT sp.party_type, sp.party_id,
       SUM(CASE WHEN sp.status = 'pending' THEN sp.amount ELSE 0 END) AS pending,
       SUM(CASE WHEN sp.status = 'paid_out' THEN sp.amount ELSE 0 END) AS paid_out,
       COUNT(DISTINCT sp.order_id) AS orders,
       COALESCE(s.name, p.owner_name) AS name,
       COALESCE(s.payout_method, p.owner_payout_method) AS payout_method,
       COALESCE(s.payout_details, p.owner_payout_details) AS payout_details,
       p.name AS point_name
     FROM order_splits sp
     LEFT JOIN suppliers s ON sp.party_type = 'supplier' AND s.id = sp.party_id
     LEFT JOIN points p ON sp.party_type = 'point_owner' AND p.id = sp.party_id
     WHERE sp.status != 'cancelled'
     GROUP BY sp.party_type, sp.party_id ORDER BY sp.party_type, pending DESC`,
  ).all<Record<string, unknown>>();
  // Rent contracts: add each point's rent months to its owner's balance.
  await ensureRent(c.env);
  const { results: rent } = await c.env.DB.prepare(
    `SELECT r.point_id, SUM(CASE WHEN r.status = 'pending' THEN r.amount ELSE 0 END) AS pending, SUM(CASE WHEN r.status = 'paid_out' THEN r.amount ELSE 0 END) AS paid_out,
       p.owner_name AS name, p.owner_payout_method AS payout_method, p.owner_payout_details AS payout_details, p.name AS point_name
     FROM rent_payments r JOIN points p ON p.id = r.point_id GROUP BY r.point_id`,
  ).all<Record<string, unknown>>();
  for (const r of rent) {
    const row = results.find((x) => x.party_type === "point_owner" && x.party_id === r.point_id);
    if (row) { row.pending = (row.pending as number) + (r.pending as number); row.paid_out = (row.paid_out as number) + (r.paid_out as number); }
    else results.push({ party_type: "point_owner", party_id: r.point_id, orders: 0, ...r });
  }
  return c.json(results.map(({ payout_details, ...r }) => ({
    ...r, point_name: json(r.point_name as string, null), payout: maskPayout(r.payout_method as string | null, payout_details as string | null),
  })));
});
app.post("/admin/payouts/mark-paid", requireUser("admin"), async (c) => {
  const { partyType, partyId } = await c.req.json<{ partyType: string; partyId: string }>();
  if (!["supplier", "point_owner", "platform"].includes(partyType)) return bad(c, "bad_party");
  const r = await c.env.DB.prepare(`UPDATE order_splits SET status = 'paid_out', paid_out_at = datetime('now') WHERE party_type = ? AND party_id = ? AND status = 'pending'`)
    .bind(partyType, partyId).run();
  let rentRows = 0;
  if (partyType === "point_owner") {
    const rr = await c.env.DB.prepare(`UPDATE rent_payments SET status = 'paid_out', paid_out_at = datetime('now') WHERE point_id = ? AND status = 'pending'`).bind(partyId).run();
    rentRows = rr.meta.changes;
  }
  return c.json({ ok: true, rows: r.meta.changes + rentRows });
});

/** One-time setup after deploy: point the bot's webhook at this Worker. */
app.post("/admin/setup-webhook", requireUser("admin"), async (c) => c.json(await connectBot(c.env, new URL("/tg/webhook", c.req.url).toString())));
/** The same, called by scripts/test-bot.mjs right after it has stored the test bot's token and this secret. */
app.post("/tg/connect", async (c) => {
  if (!c.env.WEBHOOK_SECRET || !safeEqual(c.req.header("x-telegram-bot-api-secret-token") ?? "", c.env.WEBHOOK_SECRET)) return c.text("forbidden", 403);
  return c.json(await connectBot(c.env, new URL("/tg/webhook", c.req.url).toString()));
});

// ── Telegram webhook ──
app.post("/tg/webhook", async (c) => {
  const secret = c.req.header("x-telegram-bot-api-secret-token") ?? "";
  if (!c.env.WEBHOOK_SECRET || !safeEqual(secret, c.env.WEBHOOK_SECRET)) return c.text("forbidden", 403);
  await handleUpdate(c.env, await c.req.json());
  return c.json({ ok: true });
});

export default {
  fetch: app.fetch,
  // See wrangler.toml [triggers]: daily rent rows, and every 10 minutes the warnings about orders nobody has accepted.
  async scheduled(event: ScheduledController, env: Env) {
    if (event.cron === "0 1 * * *") { await ensureRent(env); return; }
    await warnUnanswered(env);
    if (new Date(event.scheduledTime).getUTCMinutes() >= 10) return; // the rest once an hour
    await restockTestFridges(env); // test site only
    await fillTestBakery(env); // test site only
    await checkFreshness(env);
    await releaseOrphans(env);
    await pruneRateLimits(env);
    await releaseStale(env); // unpaid orders past their 30-minute hold give stock back even with no traffic
    await lockerWatch(env); // readers gone quiet, doors opened for pickup but never closed
  },
};
