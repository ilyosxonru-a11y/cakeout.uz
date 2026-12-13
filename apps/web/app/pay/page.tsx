"use client";

// Demo payment page (API runs with DEMO_PAYMENTS=1). Looks like the payment step of Click / Payme /
// Uzum; pressing "Pay" approves the order at once and shows the QR that opens the fridge door.
// When real merchant accounts are connected, checkout goes to Telegram payments instead.
import Link from "next/link";
import { useEffect, useState } from "react";
import { formatPrice, pointById } from "@/lib/data";
import { fmtWeight } from "@/lib/sale";
import { useStore } from "@/lib/store";
import { api, apiEnabled, ApiError, type ApiOrder } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { SignIn } from "@/components/Telegram";
import { QrTicket } from "@/components/QrTicket";

const METHODS = { click: { name: "Click", color: "#0097e6" }, payme: { name: "Payme", color: "#00a3a3" }, uzum: { name: "Uzum", color: "#7b2cbf" } } as const;
type Method = keyof typeof METHODS;

export default function PayPage() {
  const { t, l, lang, user, refreshStock } = useStore();
  const [orderId, setOrderId] = useState<string | null>(null);
  const [method, setMethod] = useState<Method>("click");
  const [order, setOrder] = useState<ApiOrder | null | undefined>(undefined); // undefined = loading, null = not found
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [declined, setDeclined] = useState(false);
  // Countdown of the 30-minute hold on the fridge stock.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setOrderId(q.get("order"));
    const m = q.get("method") as Method;
    if (m in METHODS) setMethod(m);
  }, []);

  const load = async (id: string) => {
    const all = await api<ApiOrder[]>("/orders").catch(() => []);
    setOrder(all.find((o) => o.id === id) ?? null);
  };
  useEffect(() => {
    if (apiEnabled && user && orderId) load(orderId);
  }, [user, orderId]);

  const m = METHODS[method];
  const point = order ? pointById(order.point_id) : undefined;

  if (!apiEnabled) return <div className="container empty"><div className="notice">{t("api_off")}</div></div>;
  if (!user) return <div className="container empty"><p className="muted">{t("signin_to_order")}</p><SignIn big /></div>;
  if (order === undefined) return <div className="container empty"><p className="muted">{t("loading")}</p></div>;
  if (order === null || order.status === "cancelled") { // cancelled also covers a hold that ran out
    return (
      <div className="container empty">
        <div className="empty-ico"><Icon name="ticket" size={34} /></div>
        <p className="muted">{order?.status === "cancelled" ? t("pay_cancelled") : t("pay_not_found")}</p>
        <Link href="/catalog/" className="btn">{t("to_catalog")}</Link>
      </div>
    );
  }

  // Paid: show the door QR.
  if (order.qr) {
    return (
      <div className="container success">
        <div className="empty-ico" style={{ background: "var(--pist-soft)", color: "var(--pist)" }}><Icon name="check" size={40} /></div>
        <h1>{t("pay_ok")}</h1>
        <p className="muted">{t("pay_order")} #{order.id} · {formatPrice(order.total, lang)}</p>
        <QrTicket qr={order.qr} code={order.pickup_code} point={point ? l(point.name) : order.point_id} cell={order.cell} expiresAt={order.pickup_expires_at} />
        <Link href="/orders/" className="btn ghost">{t("my_orders")}</Link>
      </div>
    );
  }

  return (
    <div className="container pay-wrap">
      <div className="pay-sheet" style={{ ["--pm" as string]: m.color }}>
        <div className="pay-band">
          <span className="pay-brand">{m.name}</span>
          <span className="pay-secure"><Icon name="check" size={14} /> {t("pay_title")}</span>
        </div>
        <div className="pay-body">
          <div className="pay-row"><span>{t("pay_merchant")}</span><b>CakeOut</b></div>
          <div className="pay-row"><span>{t("pay_order")}</span><b>#{order.id}</b></div>
          <div className="pay-row"><span>{t("pickup_point")}</span><b>{point ? l(point.name) : order.point_id}</b></div>
          <ul className="pay-items">
            {order.items.map((i) => (
              <li key={i.product_id + i.variant}>
                <span>{l(i.name)} <em>· {t(`v_${i.variant}`)} · {i.variant === "kg" ? fmtWeight(i.qty * 100, lang) : `${fmtWeight(i.unit_weight_g, lang)} × ${i.qty}`}</em></span>
                <span>{formatPrice(i.price * i.qty, lang)}</span>
              </li>
            ))}
          </ul>
          <div className="pay-amount"><span>{t("pay_amount")}</span><b>{formatPrice(order.total, lang)}</b></div>
          {order.hold_expires_at && (() => {
            const left = Math.max(0, new Date(`${order.hold_expires_at.replace(" ", "T")}Z`).getTime() - now);
            const mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);
            return left > 0
              ? <p className={`pay-timer ${left < 5 * 60000 ? "soon" : ""}`}><Icon name="clock" size={14} /> {t("pay_time_left", { t: `${mm}:${String(ss).padStart(2, "0")}` })}</p>
              : <div className="notice">{t("pay_hold_over")}</div>;
          })()}
          {declined && <div className="notice">{t("pay_declined")}</div>}
          <button
            className="btn block pay-go"
            disabled={busy}
            onClick={async () => {
              setBusy(true); setErr(null);
              try {
                setDeclined(false);
                await api(`/orders/${order.id}/demo-pay`, { method: "POST" });
                await load(order.id);
              } catch (e) {
                const code = e instanceof ApiError ? e.code : String(e);
                if (code === "hold_expired") { refreshStock(); await load(order.id); }
                setErr(code === "hold_expired" ? t("pay_hold_over") : t("order_error", { e: code }));
              } finally { setBusy(false); }
            }}
          >
            {busy ? t("pay_paying") : `${t("pay_btn")} · ${formatPrice(order.total, lang)}`}
          </button>
          {err && <div className="notice">{err}</div>}
          <p className="pay-note"><Icon name="clock" size={14} /> {t("pay_hold")}</p>
          <p className="demo">{t("pay_demo")}</p>
          <button className="link-btn" disabled={busy} onClick={async () => {
            await api(`/orders/${order.id}/demo-fail`, { method: "POST" }).catch(() => null);
            setDeclined(true);
          }}>{t("pay_sim_fail")}</button>
          <button
            className="link-btn"
            onClick={async () => {
              await api(`/orders/${order.id}/cancel`, { method: "POST" }).catch(() => null);
              refreshStock();
              await load(order.id);
            }}
          >{t("pay_cancel")}</button>
        </div>
      </div>
    </div>
  );
}
