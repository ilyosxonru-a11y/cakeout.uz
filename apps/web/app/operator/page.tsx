"use client";

// Locker operator dashboard: pick a fridge → its health (temperature, connection), every compartment,
// orders waiting to be loaded, and the overrides operators are allowed (confirm collection, take a
// compartment out of service; admins: emergency open). For admins and locker operators.
import { useCallback, useEffect, useState } from "react";
import { points, type L10n } from "@/lib/data";
import { fmtStamp } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { api, apiEnabled, ApiError } from "@/lib/api";
import { SignIn } from "@/components/Telegram";
import type { Key } from "@/lib/i18n";

type Comp = {
  id: string; label: string; size: string; state: string; door: string; order_id: string | null; assignment: string | null; opened_at: string | null;
  /** What a baker put behind this door: loading | for_sale | held (an order) | opened | take_out | removing. */
  item: string | null; item_name: L10n | null; bakery: string | null; best_before: string | null;
};
type Dash = {
  point: { id: string; name: L10n; temp_min: number; temp_max: number; last_temp: number | null; last_temp_at: string | null; last_heartbeat_at: string | null; temp_alerted: number; offline_alerted: number; has_device: number };
  compartments: Comp[];
  queue: { id: string; status: string; paid_at: string; lines: number; supplier_statuses: string | null }[];
};
type Me = { user: { role: string }; roles: { role: string; point_id: string | null }[] };

export default function OperatorPage() {
  const { t, l, lang, user, showToast } = useStore();
  const [me, setMe] = useState<Me | null>(null);
  const [pointId, setPointId] = useState<string>("");
  const [d, setD] = useState<Dash | null>(null);
  const [loading, setLoading] = useState<{ orderId: string; label: string; compartmentId: string } | null>(null);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { if (apiEnabled && user) api<Me>("/me").then(setMe).catch(() => setMe(null)); }, [user]);
  const allowed = me ? (me.user.role === "admin" || me.roles.some((r) => r.role === "locker_operator" && !r.point_id)
    ? points.map((p) => p.id)
    : me.roles.filter((r) => r.role === "locker_operator" && r.point_id).map((r) => r.point_id as string)) : [];
  useEffect(() => { if (!pointId && allowed.length) setPointId(allowed[0]); }, [allowed, pointId]);
  const load = useCallback(() => { if (pointId) api<Dash>(`/operator/points/${pointId}`).then(setD).catch(() => setD(null)); }, [pointId]);
  useEffect(() => { load(); const id = setInterval(load, 15000); return () => clearInterval(id); }, [load]);

  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setErr(null);
    try { await fn(); if (ok) showToast(ok); load(); } catch (e) { setErr(t(`err_${e instanceof ApiError ? e.code : "x"}` as Key)); }
  };

  if (!apiEnabled) return <div className="container empty"><div className="notice">{t("api_off")}</div></div>;
  if (!user) return <div className="container empty"><SignIn big /></div>;
  if (me && !allowed.length) return <div className="container empty"><p className="muted">{t("op_no_access")}</p></div>;
  const isAdmin = me?.user.role === "admin";
  const online = d?.point.has_device ? d.point.last_heartbeat_at && Date.now() - new Date(`${d.point.last_heartbeat_at.replace(" ", "T")}Z`).getTime() < 10 * 60000 : null;

  return (
    <div className="container operator">
      <div className="page-head"><h1>{t("op_title")}</h1></div>
      <div className="chips">
        {allowed.map((id) => { const p = points.find((x) => x.id === id); return <button key={id} className={`chip ${pointId === id ? "on" : ""}`} onClick={() => { setPointId(id); setD(null); setLoading(null); }}>{p ? l(p.name) : id}</button>; })}
      </div>
      {err && <div className="notice">{err}</div>}
      {!d ? <p className="muted">{t("loading")}</p> : (
        <>
          <div className="fn-cards op-health">
            <div className={d.point.temp_alerted ? "bad" : ""}><span>{t("op_temp")} ({d.point.temp_min}…{d.point.temp_max} °C)</span><b>{d.point.last_temp == null ? "—" : `${d.point.last_temp} °C`}</b><em>{d.point.last_temp_at ? fmtStamp(d.point.last_temp_at, lang) : t("op_no_reading")}</em></div>
            <div className={online === false ? "bad" : ""}><span>{t("op_connection")}</span><b>{online === null ? t("op_no_reader") : online ? t("op_online") : t("op_offline")}</b><em>{d.point.last_heartbeat_at ? fmtStamp(d.point.last_heartbeat_at, lang) : "—"}</em></div>
            <div><span>{t("op_free")}</span><b>{d.compartments.filter((c) => c.state === "free").length} / {d.compartments.length}</b></div>
            <div><span>{t("op_to_load")}</span><b>{d.queue.length}</b></div>
          </div>

          {loading && (
            <div className="op-loading">
              <b>{t("op_put_in", { id: loading.orderId, c: loading.label })}</b>
              <span className="meta">{t("op_close_hint")}</span>
              <button className="btn small" onClick={() => act(() => api("/locker/events", { body: { pointId, type: "door_closed", compartmentId: loading.compartmentId } }).then(() => setLoading(null)), t("op_loaded"))}>{t("op_door_closed")}</button>
            </div>
          )}

          <h2 className="rf-h">{t("op_queue")}</h2>
          {d.queue.length === 0 ? <p className="muted">{t("op_queue_empty")}</p> : (
            <div className="fs-list">
              {d.queue.map((q) => (
                <div key={q.id} className="fs-row">
                  <div style={{ flex: 1 }}><b>#{q.id}</b><span className="meta">{t(`st_${q.status}` as Key)} · {q.lines} {t("op_lines")} · {fmtStamp(q.paid_at, lang)}</span></div>
                  <button className="btn small" onClick={() => act(async () => { const r = await api<{ compartmentId: string; label: string }>("/operator/load", { body: { orderId: q.id } }); setLoading({ orderId: q.id, ...r }); })}>{t("op_load")}</button>
                </div>
              ))}
            </div>
          )}

          <h2 className="rf-h">{t("op_compartments")}</h2>
          <div className="op-grid">
            {d.compartments.map((c) => ({ ...c, opened: c.assignment === "opened" || c.item === "opened" })).map((c) => (
              <div key={c.id} className={`op-cell st-${c.state} ${c.door === "open" ? "door-open" : ""} ${c.opened ? "opened" : ""}`}>
                <b>{c.label}</b>
                <span>{c.opened ? t("op_s_opened") : c.item === "for_sale" || c.item === "take_out" ? t(`op_i_${c.item}`) : t(`op_s_${c.state}` as Key)}</span>
                {c.item_name && <span>{l(c.item_name)}</span>}
                {c.bakery && <span className="meta">{c.bakery}{c.best_before && c.item !== "opened" ? ` · ${t("fresh_until", { t: fmtStamp(c.best_before, lang) })}` : ""}</span>}
                {c.order_id && <span className="meta">#{c.order_id}</span>}
                {c.opened && (
                  <div className="op-actions">
                    <input placeholder={t("rf_reason")} value={reason[c.id] ?? ""} onChange={(e) => setReason((x) => ({ ...x, [c.id]: e.target.value }))} />
                    <button className="btn ghost small" onClick={() => act(() => api(`/operator/orders/${c.order_id}/collected`, { body: { reason: reason[c.id] ?? "" } }), t("op_confirmed"))}>{t("op_confirm_collected")}</button>
                  </div>
                )}
                {!c.order_id && (c.state === "free" || c.state === "out_of_service" || c.state === "loaded" || c.state === "reserved") && (
                  <button className="link-btn" onClick={() => act(() => api(`/operator/compartments/${c.id}`, { method: "PUT", body: { state: c.state === "out_of_service" ? "free" : c.state === "free" ? "out_of_service" : "free" } }))}>
                    {c.state === "free" ? t("op_take_out") : t("op_make_free")}
                  </button>
                )}
                {isAdmin && (
                  <button className="link-btn" onClick={() => { const r = window.prompt(t("op_emergency_reason")); if (r) act(() => api(`/admin/lockers/compartments/${c.id}/open`, { body: { reason: r } }), t("op_opened")); }}>{t("op_emergency")}</button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
