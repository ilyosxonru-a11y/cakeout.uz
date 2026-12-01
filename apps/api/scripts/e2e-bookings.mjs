// Booking rules against a local `wrangler dev` (fake secrets, dry-run Telegram).
const API = process.env.API ?? "http://127.0.0.1:8787";
let failed = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "✓" : "✗"} ${m}${c ? "" : "  " + x}`); if (!c) failed++; };
const call = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let d = null; try { d = await r.json(); } catch {}
  return { status: r.status, data: d };
};
const dev = async (id, name) => (await call("POST", "/auth/dev", { id, first_name: name })).data.token;
const hook = (u) => fetch(API + "/tg/webhook", { method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "local-webhook-secret" }, body: JSON.stringify(u) });

// Two approved partners in Tashkent with payout accounts
const admin = await dev(1001, "Admin");
const mk = async (id, name) => {
  const tok = await dev(id, name);
  await call("POST", "/provider/apply", { name, regions: ["tashkent"] }, tok);
  await call("POST", `/admin/suppliers/s-${id}/approve`, null, admin);
  await call("PUT", "/provider/payout", { method: "payme", details: { holder: name, phone: "+998 90 000 00 0" + (id % 10) } }, tok);
  return tok;
};
const a = await mk(7001, "Baker A"), b = await mk(7002, "Baker B");

const av = (await call("GET", "/provider/availability?days=5", null, a)).data;
ok(av.days.length === 5 && av.points.every((p) => ["tsh-chilonzor", "tsh-yunusobod", "tsh-amir", "tsh-sergeli"].includes(p.pointId)), "availability lists only the partner's region (Tashkent points), 5 days");
const day = av.days[2];
await call("PUT", "/admin/points/tsh-sergeli/capacity", { cells: 5 }, admin);
ok((await call("GET", "/provider/availability?days=5", null, a)).data.points.find((p) => p.pointId === "tsh-sergeli").days[2].free === 5, "admin sets Sergeli to 5 cells");

ok((await call("POST", "/provider/bookings", { pointId: "tsh-sergeli", day, cells: 3 }, a)).status === 201, "baker A books 3 of 5 cells");
const over = await call("POST", "/provider/bookings", { pointId: "tsh-sergeli", day, cells: 3 }, b);
ok(over.status === 409 && over.data.error === "not_enough_space", "baker B can't book 3 more (only 2 left)");
const race = await Promise.all([1, 2, 3].map(() => call("POST", "/provider/bookings", { pointId: "tsh-sergeli", day, cells: 1 }, b)));
ok(race.filter((r) => r.status === 201).length === 2, "3 simultaneous 1-cell bookings: exactly 2 succeed, never overbooked", JSON.stringify(race.map((r) => r.status)));
const after = (await call("GET", "/provider/availability?days=5", null, b)).data.points.find((p) => p.pointId === "tsh-sergeli").days[2];
ok(after.free === 0 && after.mine === 2, "Sergeli now full; baker B sees 2 cells as theirs");

ok((await call("POST", "/provider/bookings", { pointId: "smk-registan", day, cells: 1 }, a)).data.error === "point_outside_your_regions", "can't book a point outside your regions");
ok((await call("POST", "/provider/bookings", { pointId: "tsh-amir", day: "2020-01-01", cells: 1 }, a)).data.error === "bad_day", "can't book a past date");
ok((await call("POST", "/provider/bookings", { pointId: "tsh-amir", day, cells: 0 }, a)).data.error === "bad_cells", "can't book 0 cells");

const mineA = (await call("GET", "/provider/bookings", null, a)).data;
ok((await call("DELETE", `/provider/bookings/${mineA[0].id}`, null, b)).status === 409, "baker B can't cancel baker A's booking");
ok((await call("DELETE", `/provider/bookings/${mineA[0].id}`, null, a)).data?.ok, "baker A cancels own future booking");
ok((await call("GET", "/provider/availability?days=5", null, b)).data.points.find((p) => p.pointId === "tsh-sergeli").days[2].free === 3, "cancelled cells are free again");

const ov = (await call("GET", "/provider/overview", null, b)).data;
ok(ov.bookings.upcoming === 2 && ov.bookings.cells === 2 && ov.bookings.nextDay === day, "overview shows baker B's upcoming bookings", JSON.stringify(ov.bookings));
ok(typeof ov.orders.new === "number" && typeof ov.money.pending === "number", "overview includes orders and money");
ok((await call("GET", "/admin/bookings", null, admin)).data.filter((x) => x.day === day && x.point_id === "tsh-sergeli").length === 2, "admin sees the bookings");
ok((await call("GET", "/admin/bookings", null, a)).status === 403, "partners can't see the admin bookings list");

ok((await hook({ message: { chat: { id: 7001, type: "private" }, from: { id: 7001, first_name: "A", language_code: "uz" }, text: "/partner" } })).ok, "bot answers /partner");
ok((await hook({ message: { chat: { id: 7001, type: "private" }, from: { id: 7001, first_name: "A", language_code: "ru" }, text: "/help" } })).ok, "bot answers /help");
await call("PUT", "/admin/points/tsh-sergeli/capacity", { cells: 24 }, admin);
console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll booking checks passed");
process.exit(failed ? 1 : 0);
