// Smart locker (simulated): loading into compartments, pickup confirmed by the door, commands with
// acknowledgement, temperature and offline alerts, unconfirmed doors, overrides and emergency opening.
import { execFileSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";

const API = process.env.API ?? "http://127.0.0.1:8787";
const BOT_TOKEN = "111111:LOCAL-TEST-TOKEN-not-real";
let failed = 0;
const ok = (cond, msg, extra = "") => { console.log(`${cond ? "✓" : "✗"} ${msg}${cond ? "" : "  " + extra}`); if (!cond) failed++; };
async function call(method, path, body, token, headers = {}) {
  const res = await fetch(API + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch {}
  return { status: res.status, data };
}
function widget(id, first_name) {
  const f = { id, first_name, auth_date: Math.floor(Date.now() / 1000) };
  const check = Object.keys(f).sort().map((k) => `${k}=${f[k]}`).join("\n");
  return { ...f, hash: createHmac("sha256", createHash("sha256").update(BOT_TOKEN).digest()).update(check).digest("hex") };
}
const login = async (id, n) => (await call("POST", "/auth/telegram", widget(id, n))).data.token;
const sql = (q) => execFileSync("npx", ["wrangler", "d1", "execute", "cakeout", "--local", "--command", q], { stdio: "pipe" });
const P = "frg-center";
const admin = (await call("POST", "/auth/dev", { id: 1001, first_name: "Admin" })).data.token;
const cust = await login(8301, "Lobar");
await login(8310, "Operator Farg'ona");
await call("POST", "/admin/roles", { tgId: 8310, role: "locker_operator", pointId: P }, admin);
const op = await login(8310, "Operator Farg'ona");
const dev = (await call("POST", "/admin/lockers/devices", { pointId: P, name: "Farg'ona reader" }, admin)).data;
const D = { "x-device-id": dev.id, "x-locker-key": dev.key };
const device = (method, path, body) => call(method, path, body, null, D);
const dash = async () => (await call("GET", `/operator/points/${P}`, null, op)).data;
const paidOrder = async () => {
  const o = (await call("POST", "/orders", { pointId: P, payMethod: "click", items: [{ productId: "choco-cookie", variant: "kg", qty: 2 }] }, cust)).data;
  const p = (await call("POST", `/orders/${o.id}/demo-pay`, null, cust)).data;
  return { id: o.id, qr: p.qr, pin: p.pin };
};
const myOrder = async (id) => (await call("GET", "/orders", null, cust)).data.find((o) => o.id === id);

// 1. Dashboard + permissions
const d0 = await dash();
ok(d0.compartments.length === 24 && d0.compartments.every((c) => c.state === "free"), "the fridge has 24 free compartments (A01…A24)");
ok((await call("GET", `/operator/points/${P}`, null, cust)).status === 403, "customers can't open the operator dashboard");
ok((await call("GET", "/operator/points/tsh-amir", null, op)).status === 403, "an operator sees only their own fridge");

// 2. Loading: reserve + open a compartment, device gets the command, door closed = loaded
const o1 = await paidOrder();
ok((await dash()).queue.some((q) => q.id === o1.id), "the paid order waits in the loading queue");
const load = await call("POST", "/operator/load", { orderId: o1.id }, op);
ok(load.status === 200 && load.data.label === "A01", "operator loads it: compartment A01 reserved and opened", JSON.stringify(load.data));
const cmds = (await device("GET", `/locker/commands?pointId=${P}`)).data;
const lc = cmds.find((c) => c.id === load.data.commandId);
ok(lc && lc.reason === "loading" && lc.compartment_id === load.data.compartmentId, "the reader receives the 'open for loading' command");
ok((await device("POST", `/locker/commands/${lc.id}/ack`, { pointId: P, ok: true })).status === 200, "the reader acknowledges it");
ok(!(await device("GET", `/locker/commands?pointId=${P}`)).data.some((c) => c.id === lc.id), "acknowledged commands aren't sent again");
ok((await myOrder(o1.id)).status === "paid", "not ready until the door is closed");
const closed = (await device("POST", "/locker/events", { pointId: P, type: "door_closed", compartmentId: load.data.compartmentId })).data;
const m1 = await myOrder(o1.id);
ok(closed.loaded === o1.id && m1.status === "ready" && m1.cell === "A01", "door closed → order ready in A01", JSON.stringify(closed));
ok(!(await dash()).queue.some((q) => q.id === o1.id) && (await dash()).compartments.find((c) => c.label === "A01").state === "loaded", "dashboard: A01 loaded, queue empty for it");

// 3. Pickup: the scan opens A01; collected only after the door closes
const scan = await device("POST", "/locker/scan", { pointId: P, code: o1.qr });
ok(scan.data?.open === true && scan.data.cell === "A01", "customer's QR opens compartment A01", JSON.stringify(scan.data));
ok((await myOrder(o1.id)).status === "ready", "the scan alone does NOT mark the order collected");
await device("POST", "/locker/events", { pointId: P, type: "door_opened", compartmentId: load.data.compartmentId });
const done = (await device("POST", "/locker/events", { pointId: P, type: "door_closed", compartmentId: load.data.compartmentId })).data;
ok(done.collected === o1.id && (await myOrder(o1.id)).status === "picked_up", "door closed after pickup → collected");
ok((await dash()).compartments.find((c) => c.label === "A01").state === "free", "A01 is free again");

// 4. Door never closed → alert, then operator override (reason required)
const o2 = await paidOrder();
const s2 = await call("POST", "/locker/scan", { pointId: P, code: o2.pin }, op); // demo: loads automatically, then opens
ok(s2.data?.open === true, "operator's simulator opens with the PIN");
sql(`UPDATE locker_assignments SET opened_at = datetime('now', '-6 minutes') WHERE order_id = '${o2.id}'`);
ok((await call("POST", "/admin/lockers/watch", null, admin)).data.openDoors >= 1, "an open, unconfirmed door raises an alert after 5 minutes");
ok((await call("POST", "/admin/lockers/watch", null, admin)).data.openDoors === 0, "…only once");
ok((await call("POST", `/operator/orders/${o2.id}/collected`, {}, op)).data?.error === "reason_required", "override needs a reason");
ok((await call("POST", `/operator/orders/${o2.id}/collected`, { reason: "Sensor ishlamadi, mijoz oldi" }, op)).status === 200 && (await myOrder(o2.id)).status === "picked_up", "operator confirms the collection");
ok((await call("GET", `/admin/audit?entity=order&id=${o2.id}`, null, admin)).data.some((a) => a.action === "locker.override_collected"), "the override is in the audit log");

// 5. Temperature
const t1 = (await device("POST", "/locker/events", { pointId: P, type: "temperature", value: 9.5 })).data;
ok(t1.alert === "temperature", "9.5 °C (limit 2–6) raises a temperature alert");
ok(!(await device("POST", "/locker/events", { pointId: P, type: "temperature", value: 9.8 })).data.alert, "no repeat alert while it stays warm");
ok((await device("POST", "/locker/events", { pointId: P, type: "temperature", value: 4.1 })).data.recovered === "temperature", "back to 4.1 °C clears it");
ok((await dash()).point.last_temp === 4.1, "dashboard shows the latest reading");
ok((await device("POST", "/locker/events", { pointId: P, type: "temperature", value: 500 })).data?.error === "bad_value", "impossible readings are refused");
ok((await call("PUT", `/admin/points/${P}/temperature`, { min: 6, max: 2 }, admin)).data?.error === "bad_range", "temperature range must make sense");

// 6. Offline reader
await device("POST", "/locker/events", { pointId: P, type: "heartbeat" });
sql(`UPDATE points SET last_heartbeat_at = datetime('now', '-15 minutes') WHERE id = '${P}'`);
ok((await call("POST", "/admin/lockers/watch", null, admin)).data.offline >= 1, "a reader silent for 10+ minutes raises an offline alert");
ok((await call("POST", "/admin/lockers/watch", null, admin)).data.offline === 0, "…once per outage");

// 7. Commands expire; failures alert; emergency open
const o3 = await paidOrder();
const l3 = (await call("POST", "/operator/load", { orderId: o3.id }, op)).data;
sql(`UPDATE locker_commands SET created_at = datetime('now', '-2 minutes') WHERE id = ${l3.commandId}`);
ok(!(await device("GET", `/locker/commands?pointId=${P}`)).data.some((c) => c.id === l3.commandId), "commands older than 60 s expire instead of opening late");
const l3b = (await call("POST", "/operator/load", { orderId: o3.id }, op)).data;
ok(l3b.compartmentId === l3.compartmentId, "asking again reopens the same compartment");
ok((await device("POST", `/locker/commands/${l3b.commandId}/ack`, { pointId: P, ok: false })).status === 200, "the reader reports the door didn't open");
ok((await call("POST", `/admin/lockers/compartments/${l3.compartmentId}/open`, {}, admin)).data?.error === "reason_required", "emergency open needs a reason");
const em = await call("POST", `/admin/lockers/compartments/${l3.compartmentId}/open`, { reason: "Qulf tiqilib qoldi" }, admin);
ok(em.status === 200 && (await call("GET", `/admin/audit?entity=compartment&id=${l3.compartmentId}`, null, admin)).data.some((a) => a.action === "locker.emergency_open"), "emergency open is sent and audited");

// 8. Out of service, refund, and wrong readers
const busy = (await dash()).compartments.find((c) => c.id === l3.compartmentId);
ok((await call("PUT", `/operator/compartments/${busy.id}`, { state: "out_of_service" }, op)).data?.error === "compartment_in_use", "a compartment in use can't be taken out of service");
const free = (await dash()).compartments.find((c) => c.state === "free");
await call("PUT", `/operator/compartments/${free.id}`, { state: "out_of_service" }, op);
const o4 = await paidOrder();
ok((await call("POST", "/operator/load", { orderId: o4.id }, op)).data.compartmentId !== free.id, "out-of-service compartments are skipped");
await device("POST", "/locker/events", { pointId: P, type: "door_closed", compartmentId: l3.compartmentId }); // o3 loaded
await call("POST", `/admin/orders/${o3.id}/refund`, { all: true, reason: "Mijoz bekor qildi" }, admin);
ok((await call("PUT", `/operator/compartments/${l3.compartmentId}`, { state: "free" }, op)).status === 200, "after a full refund the operator can empty and free the compartment");
const other = (await call("POST", "/admin/lockers/devices", { pointId: "tsh-amir", name: "Amir reader" }, admin)).data;
ok((await call("POST", "/locker/events", { pointId: P, type: "heartbeat" }, null, { "x-device-id": other.id, "x-locker-key": other.key })).status === 401, "another fridge's reader can't send events here");

console.log(failed ? `\n${failed} FAILED` : "\nAll locker checks passed");
process.exit(failed ? 1 : 0);
