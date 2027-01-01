// Supplier staff invites: the owner shares a one-time link; whoever opens it (signed in with Telegram) becomes staff.
import { hasBot, type Env } from "./env";

/** Where an invitation leads: to the bot, or, while there is none (test site, local), to the bakery app itself. */
export const inviteLink = (env: Env, code: string) => (hasBot(env) ? `https://t.me/${env.BOT_USERNAME}?start=staff_${code}` : `${env.SITE_ORIGIN}/partner/?staff=${code}`);

export async function claimStaff(env: Env, tgId: number, code: string): Promise<{ supplierId: string } | { error: string }> {
  const inv = await env.DB.prepare(`SELECT supplier_id, created_by FROM staff_invites WHERE code = ? AND used_at IS NULL AND expires_at > datetime('now')`).bind(code).first<{ supplier_id: string; created_by: number }>();
  if (!inv) return { error: "invite_invalid" };
  if (await env.DB.prepare(`SELECT 1 FROM suppliers WHERE id = ? AND owner_tg_id = ?`).bind(inv.supplier_id, tgId).first()) return { error: "already_owner" };
  const r = await env.DB.prepare(`UPDATE staff_invites SET used_by = ?, used_at = datetime('now') WHERE code = ? AND used_at IS NULL`).bind(tgId, code).run();
  if (!r.meta.changes) return { error: "invite_invalid" };
  if (!(await env.DB.prepare(`SELECT 1 FROM user_roles WHERE tg_id = ? AND role = 'supplier_staff' AND supplier_id = ?`).bind(tgId, inv.supplier_id).first()))
    await env.DB.prepare(`INSERT INTO user_roles (tg_id, role, supplier_id, granted_by) VALUES (?, 'supplier_staff', ?, ?)`).bind(tgId, inv.supplier_id, inv.created_by).run();
  return { supplierId: inv.supplier_id };
}

/** The bakery's owner and staff on Telegram, each with their language. */
export async function bakeryChats(env: Env, supplierId: string) {
  const { results } = await env.DB.prepare(
    `SELECT u.tg_id AS id, u.lang FROM suppliers s JOIN users u ON u.tg_id = s.owner_tg_id WHERE s.id = ?1
     UNION SELECT u.tg_id, u.lang FROM user_roles r JOIN users u ON u.tg_id = r.tg_id WHERE r.role = 'supplier_staff' AND r.supplier_id = ?1`,
  ).bind(supplierId).all<{ id: number; lang: string | null }>();
  return results.map((r) => ({ id: r.id, lang: r.lang === "ru" ? "ru" as const : "uz" as const }));
}
