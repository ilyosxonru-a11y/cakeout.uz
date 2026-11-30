"use client";

import Link from "next/link";
import { useState } from "react";
import { formatPrice, isAvailableAt, pointById, productById, supplierById, type Product } from "@/lib/data";
import { useStore } from "@/lib/store";
import { thumbBg } from "@/components/ProductCard";
import { PointSelect } from "@/components/PointSelect";

const PAY = ["Click", "Payme", "Uzum"] as const;

export default function CartPage() {
  const { t, l, lang, cart, setQty, clear, pointId } = useStore();
  const [pay, setPay] = useState<(typeof PAY)[number]>("Click");
  const [phone, setPhone] = useState("+998 ");
  const [done, setDone] = useState<{ code: string; point: string } | null>(null);

  const lines = Object.entries(cart)
    .map(([id, qty]) => ({ p: productById(id), qty }))
    .filter((x): x is { p: Product; qty: number } => !!x.p);

  // Orders are split per supplier — each supplier gets only their part.
  const bySupplier = new Map<string, typeof lines>();
  for (const x of lines) bySupplier.set(x.p.supplier, [...(bySupplier.get(x.p.supplier) ?? []), x]);

  const total = lines.reduce((sum, x) => sum + x.p.price * x.qty, 0);
  const point = pointId ? pointById(pointId) : undefined;
  const allAvailable = lines.every((x) => isAvailableAt(x.p, pointId));
  const phoneOk = phone.replace(/\D/g, "").length === 12;
  const canOrder = !!point && allAvailable && phoneOk;

  if (done) {
    return (
      <div className="container success">
        <div style={{ fontSize: "4rem" }}>🎉</div>
        <h1>{t("success_title")}</h1>
        <p>{t("success_text")}</p>
        <span className="meta">{t("your_code")} · {done.point}</span>
        <div className="code">{done.code}</div>
        <p className="demo">{t("demo_note")}</p>
        <Link href="/catalog/" className="btn ghost">{t("to_catalog")}</Link>
      </div>
    );
  }

  if (!lines.length) {
    return (
      <div className="container empty">
        <div style={{ fontSize: "4rem" }}>🛒</div>
        <h2>{t("cart_empty")}</h2>
        <Link href="/catalog/" className="btn">{t("to_catalog")}</Link>
      </div>
    );
  }

  return (
    <div className="container">
      <div className="cart-layout">
        <div>
          {[...bySupplier.entries()].map(([sid, items]) => (
            <div className="group" key={sid}>
              <h3>{t("from_supplier")} {supplierById(sid).name}</h3>
              {items.map(({ p, qty }) => (
                <div className="line" key={p.id}>
                  <div className="mini" style={{ background: thumbBg(p.hue), opacity: isAvailableAt(p, pointId) ? 1 : 0.4 }}>{p.emoji}</div>
                  <div>
                    <Link href={`/product/${p.id}/`}><strong>{l(p.name)}</strong></Link>
                    <div className="meta">{formatPrice(p.price, lang)}</div>
                    {!isAvailableAt(p, pointId) && <div className="meta" style={{ color: "var(--warn)" }}>{t("not_here")}</div>}
                  </div>
                  <div className="qty">
                    <button onClick={() => setQty(p.id, qty - 1)} aria-label={t("remove")}>−</button>
                    <span>{qty}</span>
                    <button onClick={() => setQty(p.id, qty + 1)}>+</button>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>

        <aside className="summary">
          <label>{t("pickup_point")}<PointSelect /></label>
          {!point && <div className="notice" style={{ marginTop: 0 }}>{t("pick_point_first")}</div>}
          {point && !allAvailable && <div className="notice" style={{ marginTop: 0 }}>{t("unavailable_items")}</div>}
          <label>
            {t("phone")}
            <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="+998 90 123 45 67" />
          </label>
          <div>
            <div style={{ fontSize: ".9rem", fontWeight: 600, marginBottom: 6 }}>{t("payment")}</div>
            <div className="pay">
              {PAY.map((m) => (
                <button key={m} className={pay === m ? "on" : ""} onClick={() => setPay(m)}>{m}</button>
              ))}
            </div>
          </div>
          <div className="total"><span>{t("total")}</span><span>{formatPrice(total, lang)}</span></div>
          <button
            className="btn block"
            disabled={!canOrder}
            onClick={() => {
              setDone({ code: String(Math.floor(100000 + Math.random() * 900000)), point: point ? l(point.name) : "" });
              clear();
            }}
          >
            {t("checkout")} · {pay}
          </button>
          <p className="demo">{t("demo_note")}</p>
        </aside>
      </div>
    </div>
  );
}
