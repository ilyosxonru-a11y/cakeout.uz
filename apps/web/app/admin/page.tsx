"use client";

import { useEffect, useState } from "react";
import { regions } from "@/lib/data";
import { useStore } from "@/lib/store";
import { api, apiEnabled } from "@/lib/api";
import { SignIn } from "@/components/Telegram";
import { Icon } from "@/components/Icon";

type Pending = { id: string; name: string; phone: string | null; about: string | null; regions: string; username: string | null; created_at: string };

/** Admin: review partner applications and connect the bot's webhook. */
export default function AdminPage() {
  const { t, l, user, showToast } = useStore();
  const [list, setList] = useState<Pending[] | null>(null);
  const load = () => api<Pending[]>("/admin/suppliers?status=pending").then(setList).catch(() => setList([]));
  useEffect(() => { if (apiEnabled && user?.role === "admin") load(); }, [user]);

  const decide = async (id: string, action: "approve" | "reject") => {
    await api(`/admin/suppliers/${id}/${action}`, { method: "POST" });
    load();
  };
  const webhook = async () => {
    const r = await api<{ ok: boolean; url: string }>("/admin/setup-webhook", { method: "POST" });
    showToast(r.ok ? `✓ ${r.url}` : "✗ setWebhook");
  };

  return (
    <div className="container">
      <div className="page-head" style={{ marginBottom: 20 }}><h1>{t("adm_title")}</h1></div>
      {!apiEnabled ? (
        <div className="notice">{t("api_off")}</div>
      ) : !user ? (
        <SignIn big />
      ) : user.role !== "admin" ? (
        <div className="notice">{t("adm_forbidden")}</div>
      ) : (
        <>
          <button className="btn tg" onClick={webhook}><Icon name="send" size={18} /> {t("adm_webhook")}</button>
          <section style={{ marginTop: 32 }}>
            <div className="section-head"><h2>{t("adm_pending")}</h2></div>
            {list === null ? <p className="muted">{t("loading")}</p> : list.length === 0 ? <p className="muted">{t("adm_none")}</p> : (
              <div className="orders">
                {list.map((s) => (
                  <article key={s.id} className="order">
                    <div className="order-head"><b>{s.name}</b>{s.username && <span className="meta">@{s.username}</span>}</div>
                    {s.phone && <div className="meta"><Icon name="phone" size={14} />{s.phone}</div>}
                    {s.about && <p className="muted">{s.about}</p>}
                    <div className="meta"><Icon name="map" size={14} />{(JSON.parse(s.regions || "[]") as string[]).map((id) => { const r = regions.find((x) => x.id === id); return r ? l(r.name) : id; }).join(", ")}</div>
                    <div className="order-foot">
                      <span />
                      <div style={{ display: "flex", gap: 8 }}>
                        <button className="btn ghost small" onClick={() => decide(s.id, "reject")}>{t("adm_reject")}</button>
                        <button className="btn small" onClick={() => decide(s.id, "approve")}>{t("adm_approve")}</button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
