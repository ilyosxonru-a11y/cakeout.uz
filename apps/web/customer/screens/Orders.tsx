"use client";

// My orders, and collecting one from the fridge.
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { api } from "@/lib/api";
import { formatPrice, pointById, productById, products } from "@/lib/data";
import { fmtDay, fmtStamp } from "@/lib/dates";
import { cartKey, fmtWeight, needsStock, unitOf } from "@/lib/sale";
import { useStore } from "@/lib/store";
import { openLink, useAwake } from "@/kit/phone";
import { canCollect, doorsOf, LIVE, useApp, useProducts, type Order } from "../state";
import { Ico, Pic, Title } from "../ui";

const time = (sql: string) => new Date(`${sql.replace(" ", "T")}Z`).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

export function Orders() {
  const { l, lang, user, add, clear, showToast, refreshStock } = useStore();
  const { on, tx, go, sheet, orders, ordersError, loadOrders } = useApp();
  const { canBuy, left } = useProducts();
  const words = (o: Order) => o.items.map((i) => `${l(i.name).replace(/ \(.+\)$/, "")}${i.variant === "kg" ? ` ${fmtWeight(i.qty * 100, lang)}` : i.qty > 1 ? `\u00a0×\u00a0${i.qty}` : ""}`).join(", ");

  if (!user) return <div className="ca-screen"><Title>{tx("orders")}</Title><div className="ca-empty"><p>{tx("guestSub")}</p><button className="ca-btn tg" onClick={() => sheet("signin")}>{tx("signIn")}</button></div></div>;
  const live = orders?.filter((o) => LIVE.includes(o.status)) ?? [], old = orders?.filter((o) => !LIVE.includes(o.status)) ?? [];

  const again = (o: Order) => {
    const items = o.items.flatMap((i) => { const p = productById(i.product_id); return p && unitOf(p, i.variant) && canBuy(p, i.variant) ? [{ key: cartKey(p.id, i.variant), n: Math.min(i.qty, left(p, i.variant)) }] : []; });
    if (!items.length) return showToast(tx("gone"));
    clear();
    for (const i of items) add(i.key, i.n);
    go({ s: "cart" });
  };
  const cancel = async (o: Order) => { await api(`/orders/${o.id}/cancel`, { method: "POST" }).catch(() => showToast(tx("error"))); refreshStock(); loadOrders(); };

  const card = (o: Order) => {
    const wait = o.status === "awaiting_payment", point = pointById(o.point_id), expired = o.pickup_state === "expired";
    const baking = o.items.some((i) => { const p = productById(i.product_id); return p && !i.from_door && !needsStock(p, i.variant); });
    const step = o.status === "ready" ? 2 : o.status === "preparing" ? 1 : 0, part = step < 2 && canCollect(o);
    const tone = expired ? "amber" : step === 2 || part || (o.qr && !baking) ? "green" : "amber";
    return (
      <article key={o.id} className={`ca-order ${tone}`}>
        <h2>{tx(expired ? "hExpired" : wait ? "hWait" : o.status === "ready" ? "hReady" : part ? "hPart" : o.status === "preparing" ? "hBake" : "hPaid")}</h2>
        <p>{expired ? tx("hExpiredSub") : <>{point && l(point.name)}{o.pickup_date ? ` · ${tx("forDay", { d: fmtDay(o.pickup_date, lang) })}` : ""}{wait && o.hold_expires_at ? ` · ${tx("payBy", { t: time(o.hold_expires_at) })}` : ""}{part ? <><br />{tx("restLater")}</> : null}</>}</p>
        {!wait && !expired && <div className="ca-steps">{(["s0", "s1", "s2", "s3"] as const).filter((s) => baking || s !== "s1" || step === 1).map((s) => { const i = Number(s[1]); return <span key={s} className={`${i <= step ? "done" : ""} ${i === step ? "now" : ""}`}>{tx(s)}</span>; })}</div>}
        <div className="ca-thumbs">{o.items.slice(0, 5).map((i) => { const p = productById(i.product_id); return p && <Pic key={`${i.product_id}|${i.variant}`} p={p} size={140} />; })}</div>
        <p className="what">№ {o.id} · {words(o)} · <b>{formatPrice(o.total, lang)}</b></p>
        {wait ? <><button className="ca-btn" onClick={() => (o.pay?.demo ? sheet("pay", o.id) : o.pay && openLink(o.pay.payUrl))}>{tx("payBtn")}</button><button className="ca-textbtn" onClick={() => cancel(o)}>{tx("cancel")}</button></>
          : o.qr || o.pickup_state === "used" ? <button className="ca-btn" onClick={() => go({ s: "pickup", id: o.id })}>{tx("openDoor")}</button> : null}
      </article>
    );
  };

  return (
    <div className="ca-screen">
      <Title>{tx("orders")}</Title>
      {ordersError && <div className="ca-empty"><p>{tx("offline")}</p><button className="ca-btn" onClick={loadOrders}>{tx("retry")}</button></div>}
      {orders === null && !ordersError && <p className="ca-empty">{tx("loading")}…</p>}
      {live.map(card)}
      {orders && !orders.length && <div className="ca-empty"><p>{tx("noOrders")}</p><button className="ca-btn" onClick={() => go({ s: "home" })}>{tx("openFridge")}</button></div>}
      {!!old.length && <h2 className="ca-h3">{tx("past")}</h2>}
      {old.map((o) => (
        <div key={o.id} className="ca-past">{productById(o.items[0]?.product_id) && <span className="thumb"><Pic p={productById(o.items[0].product_id)!} size={140} /></span>}<div><b>{words(o)}</b><small>{fmtStamp(o.created_at, lang)} · {o.status === "cancelled" ? tx("cancelled") : o.status === "refunded" ? tx("refunded") : formatPrice(o.total, lang)}</small>{on("rating") && o.status === "picked_up" && <Stars o={o} small />}</div>
          {on("reorder") && <button className="ca-small" onClick={() => again(o)}>{tx("again")}</button>}</div>
      ))}
    </div>
  );
}

function Stars({ o, small }: { o: Order; small?: boolean }) {
  const { showToast } = useStore();
  const { tx, loadOrders } = useApp();
  const [mine, setMine] = useState(o.rating ?? 0);
  const give = async (n: number) => {
    const was = mine;
    setMine(n);
    try { await api(`/orders/${o.id}/rating`, { body: { rating: n } }); loadOrders(); if (small) showToast(tx("thanks")); } catch { setMine(was); showToast(tx("error")); }
  };
  return <><div className={`ca-stars ${small ? "small" : ""}`}>{[1, 2, 3, 4, 5].map((n) => <button key={n} aria-label={`${n} / 5`} aria-pressed={n === mine} onClick={() => give(n)}><Ico n="star" size={small ? 24 : 40} w={1.6} fill={n <= mine ? "currentColor" : "none"} /></button>)}</div>{!small && <p className="ca-thanks" role="status">{tx(mine ? "thanks" : "rate")}</p>}</>;
}

export function Pickup() {
  const { l, lang, showToast } = useStore();
  const { on, tx, nav, go, back, orders, loadOrders, testLogin } = useApp();
  const o = orders?.find((x) => x.id === nav.id);
  const [svg, setSvg] = useState("");
  const [busy, setBusy] = useState(false);
  const qr = o?.qr;
  useEffect(() => { if (qr) QRCode.toString(qr, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#2b1420", light: "#ffffff" } }).then(setSvg).catch(() => setSvg("")); }, [qr]);
  useAwake(); // "door open" and "collected" appear by themselves

  if (!o) return <div className="ca-screen"><p className="ca-empty">{tx(orders ? "noOrders" : "loading")}</p><button className="ca-btn" onClick={() => go({ s: "orders" })}>{tx("orders")}</button></div>;
  if (o.status === "picked_up") {
    const p = productById(o.items[0]?.product_id) ?? products[0];
    return <div className="ca-done">{p && <Pic p={p} size={700} />}<h1>{tx("enjoy")}</h1>{on("rating") && <Stars o={o} />}<button className="ca-btn" onClick={() => go({ s: "home" })}>{tx("toHome")}</button></div>;
  }
  const point = pointById(o.point_id), open = o.pickup_state === "used", doors = doorsOf(o), many = doors.length > 1, c = doors.map((d) => d.label).join(", ");
  const mine = doors.map((d) => Number(d.label.match(/\d+/)?.[0] ?? 0)), size = Math.max(12, ...mine, Math.min(24, point?.cells ?? 12));
  const inside = (d: (typeof doors)[number]) => o.items.find((i) => i.product_id === d.product_id && i.variant === d.variant);
  const part = !o.qr && !open && !!o.doors?.some((d) => d.status === "collected");
  const door = async (action: "open" | "close") => { setBusy(true); await api(`/orders/${o.id}/demo-door`, { body: { action } }).catch(() => showToast(tx("error"))); await loadOrders(); setBusy(false); };
  return (
    <div className="ca-pickup">
      <div className="ca-pickhead"><button className="ca-round" aria-label={tx("back")} onClick={back}><Ico n="back" size={22} w={2.4} /></button><div><b>{point && l(point.name)}</b><small>{point && l(point.address)}</small></div></div>
      {open ? <><h1>{c ? tx(many ? "openedMany" : "opened", { c }) : tx("doorOpen")}</h1><p>{tx(many ? "takeAll" : "takeIt")}</p></> : o.qr ? <>
        <h1>{tx("showQr")}</h1>
        <div className="ca-qr">
          {/* biome-ignore lint/security/noDangerouslySetInnerHtml: SVG generated locally by the qrcode library from our own signed payload, never from user input */}
          <div role="img" aria-label="QR" dangerouslySetInnerHTML={{ __html: svg }} />
          {o.pickup_code && <><small>{tx("orCode")}</small><b>{o.pickup_code.slice(0, 3)} {o.pickup_code.slice(3)}</b></>}
          {o.pickup_expires_at && <small>{tx("validTill", { t: fmtStamp(o.pickup_expires_at, lang) })}</small>}
        </div></> : part ? <><h1>{tx("partDone")}</h1><p>{tx("restLater")}</p><button className="ca-btn white" onClick={() => go({ s: "home" })}>{tx("toHome")}</button></> : <h1>{tx("hPaid")}</h1>}
      {doors.length > 0 && <><div className={`ca-locker ${open ? "open" : ""}`}>{Array.from({ length: size }, (_, i) => i + 1).map((n) => <span key={n} className={mine.includes(n) ? "mine" : ""}>{n}</span>)}</div>
        {many ? <div className="yours"><p>{tx("yourDoors")}</p><ul>{doors.map((d) => { const i = inside(d); return <li key={d.label}><b>{d.label}</b>{i && <span>{l(i.name).replace(/ \(.+\)$/, "")}</span>}</li>; })}</ul></div> : <p className="yours">{tx("yourDoor", { c })}</p>}</>}
      {testLogin && (o.qr || open) && <button className="ca-btn white" disabled={busy} onClick={() => door(open ? "close" : "open")}>{tx(open ? "testClose" : "testOpen")}</button>}
    </div>
  );
}
