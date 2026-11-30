import { describe, expect, it } from "vitest";
import { createHash, createHmac } from "node:crypto";
import { readSession, signSession, verifyInitData, verifyLoginWidget } from "../src/auth";

const TOKEN = "123456:TEST-token-for-unit-tests";
const NOW = 1_800_000_000_000;
const authDate = Math.floor(NOW / 1000) - 60;

// Reference signatures computed with Node's crypto, independently of the code under test.
function widgetHash(fields: Record<string, string | number>) {
  const check = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join("\n");
  const secret = createHash("sha256").update(TOKEN).digest();
  return createHmac("sha256", secret).update(check).digest("hex");
}
function initData(user: object, date = authDate) {
  const p = new URLSearchParams({ auth_date: String(date), query_id: "AAE", user: JSON.stringify(user) });
  const check = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(TOKEN).digest();
  p.set("hash", createHmac("sha256", secret).update(check).digest("hex"));
  return p.toString();
}

describe("Login Widget", () => {
  const fields = { id: 42, first_name: "Ali", username: "ali", auth_date: authDate };
  it("accepts a valid signature", async () => {
    const u = await verifyLoginWidget({ ...fields, hash: widgetHash(fields) }, TOKEN, NOW);
    expect(u).toMatchObject({ id: 42, first_name: "Ali", username: "ali" });
  });
  it("rejects tampered data", async () => {
    expect(await verifyLoginWidget({ ...fields, id: 43, hash: widgetHash(fields) }, TOKEN, NOW)).toBeNull();
  });
  it("rejects a different bot token", async () => {
    expect(await verifyLoginWidget({ ...fields, hash: widgetHash(fields) }, "other:token", NOW)).toBeNull();
  });
  it("rejects logins older than a day", async () => {
    const old = { ...fields, auth_date: authDate - 2 * 86400 };
    expect(await verifyLoginWidget({ ...old, hash: widgetHash(old) }, TOKEN, NOW)).toBeNull();
  });
});

describe("Mini App initData", () => {
  it("accepts valid initData", async () => {
    expect(await verifyInitData(initData({ id: 7, first_name: "Zarina" }), TOKEN, NOW)).toMatchObject({ id: 7, first_name: "Zarina" });
  });
  it("rejects a forged user", async () => {
    const forged = initData({ id: 7, first_name: "Zarina" }).replace(encodeURIComponent('"id":7'), encodeURIComponent('"id":8'));
    expect(await verifyInitData(forged, TOKEN, NOW)).toBeNull();
  });
  it("rejects stale initData", async () => {
    expect(await verifyInitData(initData({ id: 7, first_name: "Z" }, authDate - 2 * 86400), TOKEN, NOW)).toBeNull();
  });
});

describe("sessions", () => {
  it("round-trips and rejects tampering or expiry", async () => {
    const t = await signSession(42, "s3cret", NOW);
    expect(await readSession(t, "s3cret", NOW)).toBe(42);
    expect(await readSession(t, "wrong", NOW)).toBeNull();
    expect(await readSession(t.slice(0, -2) + "xx", "s3cret", NOW)).toBeNull();
    expect(await readSession(t, "s3cret", NOW + 31 * 86400_000)).toBeNull();
  });
});
