// Supplier staff invites: the owner shares a one-time link; whoever opens it (signed in with Telegram) becomes staff.
import type { Env } from "./env";

export async function claimStaff(env: Env, tgId: number, code: string): Promise<{ supplierId: string } | { error: string }> {
  const inv = await env.DB.prepare(`SELECT supplier_id FROM staff_invites WHERE code = ? AND used_at IS NULL AND expires_at > datetime('now')`).bind(code).first<{ supplier_id: string }>();
  if (!inv) return { error: "invite_invalid" };
  if (await env.DB.prepare(`SELECT 1 FROM suppliers WHERE id = ? AND owner_tg_id = ?`).bind(inv.supplier_id, tgId).first()) return { error: "already_owner" };
  const r = await env.DB.prepare(`UPDATE staff_invites SET used_by = ?, used_at = datetime('now') WHERE code = ? AND used_at IS NULL`).bind(tgId, code).run();
  if (!r.meta.changes) return { error: "invite_invalid" };
  if (!(await env.DB.prepare(`SELECT 1 FROM user_roles WHERE tg_id = ? AND role = 'supplier_staff' AND supplier_id = ?`).bind(tgId, inv.supplier_id).first()))
    await env.DB.prepare(`INSERT INTO user_roles (tg_id, role, supplier_id) VALUES (?, 'supplier_staff', ?)`).bind(tgId, inv.supplier_id).run();
  return { supplierId: inv.supplier_id };
}
