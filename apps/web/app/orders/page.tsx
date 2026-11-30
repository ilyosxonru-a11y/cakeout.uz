"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatPrice, pointById } from "@/lib/data";
import { useStore } from "@/lib/store";
import { api, apiEnabled, type ApiOrder } from "@/lib/api";
import { openTelegram, TG } from "@/lib/telegram";
import { Icon } from "@/components/Icon";
import { SignIn, TelegramLogo } from "@/components/Telegram";
import type { Key } from "@/lib/i18n";

const BOT = `https://t.me/${TG.bot.username}?start=pay_`;

export default function OrdersPage() {
  const { t, l, lang, user } = useStore();
  const [orders, setOrders] = useState<ApiOrder[] | null>(null);

  useEffect(() => {
    if (!apiEnabled || !user) return;
    const load = () => api<ApiOrder[]>("/orders").then(setOrders).catch(() => setOrders([]));
    load();
    const timer = setInterval(load, 20000); // pick up "paid → ready" without a reload
    return () => clearInterval(timer);
  }, [user]);

  return (
    <div className="container">
      <div className="page-head" style={{ marginBottom: 20 }}><h1>{t("my_orders")}</h1></div>
      {!apiEnabled ? (
        <div className="notice">{t("api_off")}</div>
      ) : !user ? (
        <div className="empty"><p className="muted">{t("signin_to_order")}</p><SignIn big /></div>
      ) : orders === null ? (
        <p className="muted">{t("loading")}</p>
      ) : orders.length === 0 ? (
        <div className="empty">
          <div className="empty-ico"><Icon name="ticket" size={34} /></div>
          <p className="muted">{t("no_orders")}</p>
          <Link href="/catalog/" className="btn">{t("to_catalog")} <Icon name="arrow" size={18} /></Link>
        </div>
      ) : (
        <div className="orders">
          {orders.map((o) => {
            const point = pointById(o.point_id);
            return (
              <article key={o.id} className={`order st-${o.status}`}>
                <div className="order-head">
                  <b>#{o.id}</b>
                  <span className={`status st-${o.status}`}>{t(`st_${o.status}` as Key)}</span>
                </div>
                <div className="meta"><Icon name="pin" size={14} />{point ? l(point.name) : o.point_id} · {new Date(o.created_at + "Z").toLocaleString(lang === "en" ? "en-GB" : "ru-RU", { dateStyle: "short", timeStyle: "short" })}</div>
                <ul className="order-items">
                  {o.items.map((i) => <li key={i.product_id}>{l(i.name)} × {i.qty}</li>)}
                </ul>
                <div className="order-foot">
                  <b>{formatPrice(o.total, lang)}</b>
                  {o.status === "awaiting_payment" && (
                    <a href={BOT + o.id} className="btn tg small" onClick={(e) => { e.preventDefault(); openTelegram(BOT + o.id); }}>
                      <TelegramLogo size={16} /> {t("pay_again")}
                    </a>
                  )}
                </div>
                {o.pickup_code && (
                  <div className="ticket order-ticket">
                    <div className="ticket-head"><span className="ok"><Icon name="check" size={15} /></span>{t("your_code")}</div>
                    <div className="ticket-code">{o.pickup_code.slice(0, 3)} {o.pickup_code.slice(3)}</div>
                    {o.cell && <div className="ticket-foot"><span>{t("ticket_cell")}</span><span>{o.cell}</span></div>}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
