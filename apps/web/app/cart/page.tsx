"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { fmtWeight, orderItem, parseKey, stepOf, unitOf, unitsLeft, type Choice } from "@/lib/sale";
import { formatPrice, isAvailableAt, pointById, productById, productHref, supplierById, type Product } from "@/lib/data";
import { useStore } from "@/lib/store";
import { Photo } from "@/components/ProductCard";
import { PointSelect } from "@/components/PointSelect";
import { Icon } from "@/components/Icon";
import { CatalogGate } from "@/components/CatalogGate";
import { SignIn, TelegramLogo } from "@/components/Telegram";
import { api, apiEnabled, ApiError } from "@/lib/api";
import { openTelegram } from "@/lib/telegram";

const PAY = ["Click", "Payme", "Uzum"] as const;

export default function CartPage() {
  const { t, l, lang, cart, setQty, clear, pointId, user, showToast, stock, refreshStock, catalogStatus } = useStore();
  const router = useRouter();
  const [pay, setPay] = useState<(typeof PAY)[number]>("Click");
  // Live mode: which methods can actually be paid right now (no merchant account → not offered).
  const [usable, setUsable] = useState<Record<string, boolean> | null>(null);
  // Demo or real payment is the server's decision (demoPayMENTS), so there is only one switch.
  const [demoPay, setDemoPay] = useState(false);
  useEffect(() => {
    if (!apiEnabled) return;
    api<{ method: string; available: boolean; provider: string | null }[]>("/payments/methods")
      .then((list) => {
        setDemoPay(list.some((x) => x.provider === "simulated"));
        const m = Object.fromEntries(list.map((x) => [x.method, x.available]));
        setUsable(m);
        const first = PAY.find((p) => m[p.toLowerCase()]);
        if (first) setPay((cur) => (m[cur.toLowerCase()] ? cur : first));
      })
      .catch(() => setUsable(null));
  }, []);
  const [phone, setPhone] = useState("+998 ");
  const [done, setDone] = useState<{ code: string; point: string } | null>(null);
  // Live mode: the order exists on the server and waits for payment in Telegram.
  const [placed, setPlaced] = useState<{ id: string; payUrl: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // One key per checkout attempt: a double tap or a retry after a network error can't create a second order.
  const [idemKey, setIdemKey] = useState(() => crypto.randomUUID());
  const [err, setErr] = useState<string | null>(null);

  type Line = { key: string; p: Product; variant: Choice; qty: number; by: number; price: number; weightG: number | null; left: number };
  const lines: Line[] = Object.entries(cart).flatMap(([key, n]) => {
    const { id, variant } = parseKey(key);
    const p = productById(id);
    const u = p && unitOf(p, variant);
    if (!p || !u) return [];
    const by = stepOf(pointId, p, variant); // sweets packed by the baker are sold by the bag
    return [{ key, p, variant, by, qty: Math.ceil(n / by) * by, price: u.price, weightG: u.weightG, left: unitsLeft(stock, pointId, p, variant) }];
  });

  // Orders are split per supplier — each supplier gets only their part.
  const bySupplier = new Map<string, typeof lines>();
  for (const x of lines) bySupplier.set(x.p.supplier, [...(bySupplier.get(x.p.supplier) ?? []), x]);

  const total = lines.reduce((sum, x) => sum + x.price * x.qty, 0);
  const totalWeight = lines.reduce((sum, x) => sum + (x.weightG ?? 0) * x.qty, 0);
  const enough = lines.every((x) => x.qty <= x.left);
  const point = pointId ? pointById(pointId) : undefined;
  const allAvailable = lines.every((x) => isAvailableAt(x.p, pointId));
  // Signed in with Telegram: the bot already knows the customer, so the phone is optional.
  const phoneOk = !!user || phone.replace(/\D/g, "").length === 12;
  const canOrder = !!point && allAvailable && enough && (usable === null || !!usable[pay.toLowerCase()]) && phoneOk && (!apiEnabled || !!user) && !busy;

  if (placed) {
    return (
      <div className="container success">
        <div className="empty-ico" style={{ background: "var(--tg-soft)", color: "var(--tg)" }}><TelegramLogo size={44} /></div>
        <h1>{t("order_created", { id: placed.id })}</h1>
        <p className="muted">{t("order_pay_hint")}</p>
        <a href={placed.payUrl} className="btn tg" target="_blank" rel="noopener" onClick={(e) => { e.preventDefault(); openTelegram(placed.payUrl); }}>
          <TelegramLogo size={20} /> {t("pay_again")}
        </a>
        <Link href="/orders/" className="btn ghost">{t("my_orders")}</Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="container success">
        <h1>{t("success_title")}</h1>
        <p className="muted">{t("success_text")}</p>
        <div className="ticket" style={{ marginTop: 10 }}>
          <div className="ticket-head"><span className="ok"><Icon name="check" size={15} /></span>{t("your_code")}</div>
          <div className="ticket-code">{done.code.slice(0, 3)} {done.code.slice(3)}</div>
          <div className="ticket-foot"><span>{done.point}</span><span>{t("ticket_cell")} B-12</span></div>
        </div>
        <p className="demo">{t("demo_note")}</p>
        <Link href="/catalog/" className="btn ghost">{t("to_catalog")}</Link>
      </div>
    );
  }

  // Live mode: prices and products come from the server — don't show (or price) the cart until they've arrived.
  if (catalogStatus === "loading" || catalogStatus === "error") return <div className="container"><CatalogGate>{null}</CatalogGate></div>;

  if (!lines.length) {
    return (
      <div className="container empty">
        <div className="empty-ico"><Icon name="cart" size={36} /></div>
        <h2>{t("cart_empty")}</h2>
        <Link href="/catalog/" className="btn">{t("to_catalog")} <Icon name="arrow" size={18} /></Link>
      </div>
    );
  }

  return (
    <div className="container">
      <div className="page-head" style={{ marginBottom: 20 }}><h1>{t("nav_cart")}</h1></div>
      <div className="cart-layout">
        <div>
          {[...bySupplier.entries()].map(([sid, items]) => (
            <div className="group" key={sid}>
              <div className="group-head"><Icon name="chef" size={16} />{t("from_supplier")} {supplierById(sid).name}</div>
              {items.map(({ key, p, qty, by, variant, price, weightG, left }) => {
                const ok = isAvailableAt(p, pointId);
                return (
                  <div className="line" key={key}>
                    <Link href={productHref(p.id)} className="mini" style={{ opacity: ok ? 1 : 0.4 }}>
                      <Photo id={p.photo} alt={l(p.name)} w={144} h={144} />
                    </Link>
                    <div>
                      <Link href={productHref(p.id)}><strong>{l(p.name)}</strong></Link>
                      <div className="line-variant">
                        <span className="pill">{t(`v_${variant}`)}</span>
                        <span>{variant === "kg" ? fmtWeight(qty * 100, lang) : `${fmtWeight(weightG, lang)}${qty > 1 ? ` × ${qty}` : ""}`}</span>
                      </div>
                      <div className="meta">{formatPrice(price * qty, lang)}</div>
                      {!ok && <div className="meta" style={{ color: "#8a5a14" }}>{t("not_here")}</div>}
                      {ok && qty > left && <div className="meta" style={{ color: "#8a5a14" }}>{left > 0 ? (variant === "kg" ? t("left_w", { w: fmtWeight(left * 100, lang) }) : t("left_n", { n: left })) : t(variant === "whole" && supplierById(p.supplier).closed ? "baker_closed" : "sold_out")}</div>}
                    </div>
                    <div className="qty">
                      <button onClick={() => setQty(key, qty - by)} aria-label={t("remove")}><Icon name="minus" size={16} /></button>
                      <span>{variant === "kg" ? fmtWeight(qty * 100, lang) : qty}</span>
                      <button onClick={() => setQty(key, qty + by)} disabled={qty + by > left} aria-label="+1"><Icon name="plus" size={16} /></button>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        <aside className="summary">
          <h2>{t("checkout")}</h2>
          <label>{t("pickup_point")}<PointSelect /></label>
          {!point && <div className="notice"><Icon name="pin" size={16} />{t("pick_point_first")}</div>}
          {point && !allAvailable && <div className="notice"><Icon name="pin" size={16} />{t("unavailable_items")}</div>}
          {!user && <label>
            {t("phone")}
            <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="+998 90 123 45 67" />
          </label>}
          <div className="pay-tg">
            <div className="pay-tg-head">{demoPay ? <Icon name="shield" size={20} /> : <TelegramLogo size={22} />}<b>{demoPay ? t("pay_title") : t("pay_tg_title")}</b></div>
            <p>{demoPay ? t("pay_demo") : t("pay_tg_note")}</p>
            <div className="pay">
              {PAY.map((m) => {
                const off = usable !== null && !usable[m.toLowerCase()];
                return <button key={m} data-m={m} className={pay === m ? "on" : ""} disabled={off} title={off ? t("pay_unavailable") : undefined} onClick={() => setPay(m)}>{m}</button>;
              })}
            </div>
            {usable !== null && !Object.values(usable).some(Boolean) && <div className="notice">{t("pay_none_available")}</div>}
          </div>
          <div className="total-weight"><span className="muted"><Icon name="scale" size={14} /> {t("total_weight")}</span><b>{fmtWeight(totalWeight, lang)}</b></div>
          <div className="total"><span className="muted">{t("total")}</span><b>{formatPrice(total, lang)}</b></div>
          <button
            className="btn tg block"
            disabled={!canOrder}
            onClick={async () => {
              setErr(null);
              if (apiEnabled) {
                // Real order: prices are recalculated on the server; then pay inside Telegram.
                setBusy(true);
                try {
                  const r = await api<{ id: string; payUrl: string; demo?: boolean }>("/orders", {
                    headers: { "idempotency-key": idemKey },
                    body: { pointId, payMethod: pay.toLowerCase(), phone: user ? undefined : phone, items: lines.map(orderItem) },
                  });
                  clear();
                  setIdemKey(crypto.randomUUID());
                  refreshStock();
                  // Demo payments: our own pay page approves instantly and shows the door QR.
                  if (r.demo) return router.push(`/pay/?order=${r.id}&method=${pay.toLowerCase()}`);
                  setPlaced(r);
                  openTelegram(r.payUrl);
                } catch (e) {
                  const code = e instanceof ApiError ? e.code : String(e);
                  if (code.startsWith("out_of_stock")) refreshStock();
                  setErr(code.startsWith("out_of_stock") ? t("err_stock") : code.startsWith("bakery_closed") ? t("baker_closed") : code === "no_free_day" ? t("err_no_day") : t("order_error", { e: code }));
                } finally {
                  setBusy(false);
                }
                return;
              }
              const code = String(Math.floor(100000 + Math.random() * 900000));
              showToast(t("tg_soon"));
              setDone({ code, point: point ? l(point.name) : "" });
              clear();
            }}
          >
            {demoPay ? <>{t("pay_btn")} · {pay}</> : <><TelegramLogo size={20} /> {t("pay_tg_btn")} · {pay}</>}
          </button>
          {apiEnabled && !user && <div className="notice"><TelegramLogo size={16} />{t("signin_to_order")}</div>}
          {apiEnabled && !user && <SignIn big />}
          {err && <div className="notice">{err}</div>}
          {!apiEnabled && <p className="demo">{t("demo_note")}</p>}
        </aside>
      </div>
    </div>
  );
}
