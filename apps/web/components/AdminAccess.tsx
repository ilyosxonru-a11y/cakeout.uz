"use client";

// Admin → People & access: admins (super admins from ADMIN_TG_IDS), locker operators, couriers;
// and supplier verification documents waiting for review.
import { useEffect, useState } from "react";
import { points } from "@/lib/data";
import { fmtStamp } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { API_URL, api, ApiError, getToken } from "@/lib/api";
import type { Key } from "@/lib/i18n";

type Roles = { admins: { tg_id: number; first_name: string; username: string | null; super: boolean }[];
  roles: { tg_id: number; role: string; point_id: string | null; first_name: string; username: string | null }[] };
type Doc = { id: string; supplier: string; kind: string; bytes: number; status: string; note: string | null; uploaded_at: string };

export function AdminRoles() {
  const { t, l, showToast } = useStore();
  const [data, setData] = useState<Roles | null>(null);
  const [tgId, setTgId] = useState("");
  const [role, setRole] = useState("locker_operator");
  const [pointId, setPointId] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const load = () => api<Roles>("/admin/roles").then(setData).catch(() => setData({ admins: [], roles: [] }));
  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => { load(); }, []);
  const call = async (method: string, body: object) => {
    setErr(null);
    try { await api("/admin/roles", { method, body }); showToast(t("rl_saved")); load(); }
    catch (e) { setErr(t(`err_${e instanceof ApiError ? e.code : "x"}` as Key)); }
  };
  const pointName = (id: string | null) => { if (!id) return t("rl_all_fridges"); const p = points.find((x) => x.id === id); return p ? l(p.name) : id; };
  return (
    <section id="roles" style={{ marginTop: 32 }}>
      <div className="section-head"><h2>{t("rl_title")}</h2></div>
      <p className="muted">{t("rl_hint")}</p>
      <form className="rl-form" onSubmit={(e) => { e.preventDefault(); call("POST", { tgId: Number(tgId), role, pointId: pointId || null }); }}>
        <label>{t("rl_tgid")}<input required inputMode="numeric" value={tgId} onChange={(e) => setTgId(e.target.value.replace(/\D/g, ""))} placeholder="123456789" /></label>
        <label>{t("rl_role")}<select value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="locker_operator">{t("rl_r_locker_operator")}</option><option value="courier">{t("rl_r_courier")}</option><option value="admin">{t("rl_r_admin")}</option>
        </select></label>
        {role !== "admin" && <label>{t("pickup_point")}<select value={pointId} onChange={(e) => setPointId(e.target.value)}>
          <option value="">{t("rl_all_fridges")}</option>{points.map((p) => <option key={p.id} value={p.id}>{l(p.name)}</option>)}
        </select></label>}
        <button className="btn small" disabled={!tgId}>{t("rl_add")}</button>
      </form>
      {err && <div className="notice">{err}</div>}
      {data && (
        <table className="rf-table">
          <thead><tr><th>{t("rl_person")}</th><th>{t("rl_role")}</th><th>{t("pickup_point")}</th><th></th></tr></thead>
          <tbody>
            {data.admins.map((a) => (
              <tr key={`a${a.tg_id}`}><td>{a.first_name}{a.username ? ` @${a.username}` : ""} <span className="meta">· {a.tg_id}</span></td><td>{a.super ? t("pf_r_super") : t("rl_r_admin")}</td><td>—</td>
                <td>{!a.super && <button className="btn ghost small" onClick={() => call("DELETE", { tgId: a.tg_id, role: "admin" })}>{t("remove")}</button>}</td></tr>
            ))}
            {data.roles.filter((r) => r.role !== "supplier_staff").map((r) => (
              <tr key={`${r.tg_id}${r.role}${r.point_id}`}><td>{r.first_name}{r.username ? ` @${r.username}` : ""} <span className="meta">· {r.tg_id}</span></td><td>{t(`rl_r_${r.role}` as Key)}</td><td>{pointName(r.point_id)}</td>
                <td><button className="btn ghost small" onClick={() => call("DELETE", { tgId: r.tg_id, role: r.role, pointId: r.point_id })}>{t("remove")}</button></td></tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function AdminDocuments() {
  const { t, lang, showToast } = useStore();
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [note, setNote] = useState<Record<string, string>>({});
  const load = () => api<Doc[]>("/admin/documents?status=pending").then(setDocs).catch(() => setDocs([]));
  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => { load(); }, []);
  const open = async (id: string) => {
    const r = await fetch(`${API_URL}/documents/${id}/file`, { headers: { authorization: `Bearer ${getToken()}` } });
    if (r.ok) window.open(URL.createObjectURL(await r.blob()), "_blank", "noopener");
  };
  const decide = async (id: string, action: "approve" | "reject") => {
    await api(`/admin/documents/${id}/${action}`, { body: { note: note[id] ?? "" } });
    showToast(t("rl_saved"));
    load();
  };
  return (
    <section id="documents" style={{ marginTop: 32 }}>
      <div className="section-head"><h2>{t("dc_review")}</h2></div>
      {docs === null ? <p className="muted">{t("loading")}</p> : docs.length === 0 ? <p className="muted">{t("dc_review_none")}</p> : (
        <div className="fs-list">
          {docs.map((d) => (
            <div key={d.id} className="fs-row">
              <div style={{ flex: 1, minWidth: 0 }}><b>{d.supplier}</b><span className="meta">{t(`dc_k_${d.kind}` as Key)} · {Math.round(d.bytes / 1024)} KB · {fmtStamp(d.uploaded_at, lang)}</span></div>
              <button className="btn ghost small" onClick={() => open(d.id)}>{t("dc_open")}</button>
              <input className="fs-date" placeholder={t("rv_note")} value={note[d.id] ?? ""} onChange={(e) => setNote((x) => ({ ...x, [d.id]: e.target.value }))} />
              <button className="btn small" onClick={() => decide(d.id, "approve")}>{t("adm_approve")}</button>
              <button className="btn ghost small" onClick={() => decide(d.id, "reject")}>{t("adm_reject")}</button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
