// Freshness of what's in each fridge: expired loads are hidden from sale, and the supplier gets
// a Telegram reminder 3 hours before and again once it has expired ("please collect").
import type { Env } from "./env";
import { json } from "./env";
import { esc, sendMessage } from "./telegram";

/** SQL condition for stock that may still be sold (alias-free: use inside point_stock queries). */
export const FRESH = `(best_before IS NULL OR best_before > datetime('now'))`;
export const SOON_HOURS = 3;
export const MAX_SHELF_HOURS = 24 * 90;

/** "2026-12-03T18:00" / ISO with zone → UTC "YYYY-MM-DD HH:MM:SS", or null if invalid. */
export function toSqlUtc(input: string): string | null {
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 19).replace("T", " ");
}
export const sqlUtcIn = (hours: number) => new Date(Date.now() + hours * 3600_000).toISOString().slice(0, 19).replace("T", " ");

type Row = { point_id: string; product_id: string; variant: string; qty: number; best_before: string; owner_tg_id: number | null; lang: string | null; pname: string; ptname: string };
type L = { uz?: string; ru?: string };

const T = {
  soon: { uz: "⏰ Yaroqlilik muddati {h} soat ichida tugaydi:", ru: "⏰ Срок годности истекает в ближайшие {h} ч:" },
  expired: { uz: "🚫 Muddati o'tdi — mahsulotlar sotuvdan olindi. Iltimos, muzlatgichdan olib keting:", ru: "🚫 Срок годности истёк — товары сняты с продажи. Пожалуйста, заберите их из холодильника:" },
  btn: { uz: "🧊 Muzlatgichni yangilash", ru: "🧊 Обновить холодильник" },
  v: { whole: { uz: "butun", ru: "целых" }, portion: { uz: "porsiya", ru: "порц." }, kg: { uz: "g", ru: "г" } } as Record<string, L>,
};

async function rows(env: Env, where: string) {
  const { results } = await env.DB.prepare(
    `SELECT st.point_id, st.product_id, st.variant, st.qty, st.best_before, s.owner_tg_id, u.lang, p.name AS pname, pt.name AS ptname
     FROM point_stock st JOIN products p ON p.id = st.product_id JOIN suppliers s ON s.id = p.supplier_id
     JOIN points pt ON pt.id = st.point_id LEFT JOIN users u ON u.tg_id = s.owner_tg_id
     WHERE st.qty > 0 AND st.best_before IS NOT NULL AND ${where}`,
  ).all<Row>();
  return results;
}

async function notify(env: Env, list: Row[], kind: "soon" | "expired") {
  const bySupplier = new Map<number, Row[]>();
  for (const r of list) if (r.owner_tg_id) bySupplier.set(r.owner_tg_id, [...(bySupplier.get(r.owner_tg_id) ?? []), r]);
  for (const [chat, rs] of bySupplier) {
    const lg = rs[0].lang === "ru" ? "ru" : "uz";
    const lines = rs.map((r) => `• ${esc(json<L>(r.ptname, {})[lg] ?? r.point_id)} — ${esc(json<L>(r.pname, {})[lg] ?? r.product_id)}: ${r.qty} ${T.v[r.variant]?.[lg] ?? ""}`);
    await sendMessage(env, chat, [T[kind][lg].replace("{h}", String(SOON_HOURS)), "", ...lines].join("\n"),
      [[{ text: T.btn[lg], web_app: { url: `${env.SITE_ORIGIN}/partner/#book` } }]]);
  }
}

/** Run hourly (cron) or from the admin page. Returns how many loads were flagged. */
export async function checkFreshness(env: Env) {
  const expired = await rows(env, `st.best_before <= datetime('now') AND st.expiry_notified < 2`);
  const soon = await rows(env, `st.best_before > datetime('now') AND st.best_before <= datetime('now', '+${SOON_HOURS} hours') AND st.expiry_notified < 1`);
  await notify(env, expired, "expired");
  await notify(env, soon, "soon");
  const mark = (rs: Row[], n: number) => rs.map((r) => env.DB.prepare(`UPDATE point_stock SET expiry_notified = ? WHERE point_id = ? AND product_id = ? AND variant = ?`).bind(n, r.point_id, r.product_id, r.variant));
  const stmts = [...mark(expired, 2), ...mark(soon, 1)];
  if (stmts.length) await env.DB.batch(stmts);
  return { expired: expired.length, soon: soon.length };
}
