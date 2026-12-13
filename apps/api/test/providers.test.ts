import { describe, expect, it } from "vitest";
import { holdExpired, holdExpiresAt, methodStatus, providerFor } from "../src/providers";
import type { Env } from "../src/env";

const env = (v: Partial<Env>) => v as Env;

describe("payment providers", () => {
  it("demo mode uses the simulated provider for every method", () => {
    expect(providerFor(env({ DEMO_PAYMENTS: "1" }), "payme")).toBe("simulated");
  });
  it("live mode uses Telegram Payments only where a token is set", () => {
    const e = env({ DEMO_PAYMENTS: "0", PAYMENT_TOKEN_CLICK: "tok" });
    expect(providerFor(e, "click")).toBe("telegram");
    expect(providerFor(e, "payme")).toBeNull();
    expect(methodStatus(e).filter((m) => m.available).map((m) => m.method)).toEqual(["click"]);
  });
  it("no provider at all means nothing is offered", () => {
    expect(methodStatus(env({})).some((m) => m.available)).toBe(false);
  });
});

describe("30-minute hold", () => {
  const sql = (msAgo: number) => new Date(Date.now() - msAgo).toISOString().slice(0, 19).replace("T", " ");
  it("is open for 30 minutes after the order", () => {
    expect(holdExpired(sql(29 * 60_000))).toBe(false);
    expect(holdExpired(sql(31 * 60_000))).toBe(true);
  });
  it("ends exactly 30 minutes after creation", () => {
    expect(holdExpiresAt("2026-12-13 10:00:00")).toBe("2026-12-13 10:30:00");
  });
});
