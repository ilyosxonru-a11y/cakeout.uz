"use client";

// Partner app → Account: the owner's team (staff invites) and verification documents.
import { useEffect, useState } from "react";
import { fmtStamp } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { API_URL, api, ApiError, getToken } from "@/lib/api";
import { Icon } from "./Icon";
import type { Key } from "@/lib/i18n";

type Staff = { tg_id: number; first_name: string; username: string | null; created_at: string };
type Doc = { id: string; kind: string; mime: string; bytes: number; status: "pending" | "approved" | "rejected"; note: string | null; uploaded_at: string };
const KINDS = ["license", "sanitary", "certificate", "id", "other"] as const;

export function TeamSection() {
  const { t, lang, showToast } = useStore();
  const [staff, setStaff] = useState<Staff[] | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const load = () => api<Staff[]>("/provider/staff").then(setStaff).catch(() => setStaff([]));
  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => { load(); }, []);
  const invite = async () => {
    const r = await api<{ code: string; link: string }>("/provider/staff/invites", { method: "POST" });
    setLink(r.link);
  };
  const remove = async (id: number) => { await api(`/provider/staff/${id}`, { method: "DELETE" }); showToast(t("tm_removed")); load(); };
  return (
    <section className="pd-section">
      <h2>{t("tm_title")}</h2>
      <p className="muted">{t("tm_hint")}</p>
      {link ? (
        <div className="tm-link">
          <code>{link}</code>
          <button className="btn small" onClick={() => { navigator.clipboard?.writeText(link); showToast(t("tm_copied")); }}>{t("copy")}</button>
          <span className="meta">{t("tm_link_note")}</span>
        </div>
      ) : <button className="btn small" onClick={invite}><Icon name="plus" size={16} /> {t("tm_invite")}</button>}
      {staff === null ? <p className="muted">{t("loading")}</p> : staff.length === 0 ? <p className="muted">{t("tm_none")}</p> : (
        <div className="fs-list">
          {staff.map((s) => (
            <div key={s.tg_id} className="fs-row">
              <div style={{ flex: 1 }}><b>{s.first_name}</b><span className="meta">{s.username ? `@${s.username} · ` : ""}{fmtStamp(s.created_at, lang)}</span></div>
              <button className="btn ghost small" onClick={() => remove(s.tg_id)}>{t("remove")}</button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function DocumentsSection() {
  const { t, lang, showToast } = useStore();
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [kind, setKind] = useState<(typeof KINDS)[number]>("sanitary");
  const [busy, setBusy] = useState(false);
  const load = () => api<Doc[]>("/provider/documents").then(setDocs).catch(() => setDocs([]));
  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => { load(); }, []);
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/provider/documents?kind=${kind}`, { method: "POST", headers: { "content-type": file.type, authorization: `Bearer ${getToken()}` }, body: file });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? "upload_failed");
      showToast(t("dc_uploaded"));
      load();
    } catch (e) { showToast(t(`err_${e instanceof ApiError ? e.code : "x"}` as Key)); } finally { setBusy(false); }
  };
  const open = async (id: string) => {
    const r = await fetch(`${API_URL}/documents/${id}/file`, { headers: { authorization: `Bearer ${getToken()}` } });
    if (r.ok) window.open(URL.createObjectURL(await r.blob()), "_blank", "noopener");
  };
  return (
    <section className="pd-section">
      <h2>{t("dc_title")}</h2>
      <p className="muted">{t("dc_hint")}</p>
      <div className="dc-upload">
        <select value={kind} onChange={(e) => setKind(e.target.value as (typeof KINDS)[number])} aria-label={t("dc_kind")}>
          {KINDS.map((k) => <option key={k} value={k}>{t(`dc_k_${k}` as Key)}</option>)}
        </select>
        <label className={`btn small ${busy ? "dim" : ""}`}>
          <Icon name="plus" size={16} /> {t("dc_upload")}
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" hidden disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
        </label>
      </div>
      {docs === null ? <p className="muted">{t("loading")}</p> : docs.length === 0 ? <p className="muted">{t("dc_none")}</p> : (
        <div className="fs-list">
          {docs.map((d) => (
            <div key={d.id} className="fs-row">
              <div style={{ flex: 1 }}>
                <b>{t(`dc_k_${d.kind}` as Key)}</b>
                <span className="meta">{fmtStamp(d.uploaded_at, lang)} · {Math.round(d.bytes / 1024)} KB{d.note ? ` · ${d.note}` : ""}</span>
              </div>
              <span className={`status rv-${d.status}`}>{t(`rv_${d.status}` as Key)}</span>
              <button className="btn ghost small" onClick={() => open(d.id)}>{t("dc_open")}</button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
