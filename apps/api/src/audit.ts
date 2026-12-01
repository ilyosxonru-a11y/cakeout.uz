// Audit log: who changed what. API changes by admins, partners and fridge owners are recorded automatically
// (method + route + status + masked body); door openings and payments are recorded where they happen.
import type { Context, Next } from "hono";
import type { Env, UserRow } from "./env";

const SENSITIVE = /details|key|token|secret|account|inn|mfo|phone|password|initdata|hash/i;
/** Copy of a request body with sensitive values masked and long strings cut. */
export function maskBody(v: unknown, depth = 0): unknown {
  if (depth > 4) return "…";
  if (Array.isArray(v)) return v.slice(0, 30).map((x) => maskBody(x, depth + 1));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SENSITIVE.test(k) ? "•••" : maskBody(x, depth + 1)]));
  return typeof v === "string" && v.length > 300 ? `${v.slice(0, 300)}…` : v;
}

export async function audit(env: Env, e: { actorType: "user" | "device" | "system" | "telegram"; actorId?: string | number | null; action: string; entity?: string | null; entityId?: string | null; status?: number | null; details?: unknown; ip?: string | null }) {
  await env.DB.prepare(
    `INSERT INTO audit_log (actor_type, actor_id, action, entity, entity_id, status, details, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(e.actorType, e.actorId == null ? null : String(e.actorId), e.action, e.entity ?? null, e.entityId ?? null, e.status ?? null,
    e.details === undefined ? null : JSON.stringify(maskBody(e.details)).slice(0, 4000), e.ip ?? null).run();
}

/** Middleware: record every write (POST/PUT/PATCH/DELETE) under this route group after it runs. */
export const auditWrites = (entity: string) => async (c: Context<{ Bindings: Env; Variables: { user: UserRow } }>, next: Next) => {
  if (c.req.method === "GET" || c.req.method === "OPTIONS") return next();
  const ct = c.req.header("content-type") ?? "";
  const body = ct.includes("application/json") ? await c.req.raw.clone().json().catch(() => null) : ct ? `[${ct.split(";")[0]} upload]` : null;
  await next();
  const user = c.get("user");
  // The matched route pattern (e.g. /admin/orders/:id/refund) and its :id value from the real path.
  const route = c.req.matchedRoutes.filter((r) => r.method !== "ALL").at(-1)?.path ?? c.req.path;
  const real = c.req.path.split("/"), pat = route.split("/");
  const idAt = pat.findIndex((seg) => seg.startsWith(":id"));
  await audit(c.env, {
    actorType: "user", actorId: user?.tg_id ?? null, action: `${c.req.method} ${route}`, entity, entityId: idAt >= 0 ? real[idAt] ?? null : null,
    status: c.res.status, details: body, ip: c.req.header("cf-connecting-ip") ?? null,
  }).catch(() => {}); // never fail the request because of logging
};
