"use client";

import { useState } from "react";
import { formatPrice, type Product } from "@/lib/data";
import { compositions } from "@/lib/composition";
import { cartKey, choicesOf, fmtWeight, freshUntil, needsStock, saleOf, stepOf, stockKey, unitOf, unitsLeft, type Choice } from "@/lib/sale";
import { fmtStamp } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { Icon } from "./Icon";

/** "3 left" / "1.2 kg left" / "Sold out" / "Baked for you" for one variant at the chosen fridge. */
export function StockNote({ p, v, labelled }: { p: Product; v: Choice; labelled?: boolean }) {
  const { t, lang, pointId, stock } = useStore();
  if (!pointId) return null;
  const pre = labelled ? `${t(`v_${v}`)}: ` : "";
  if (!needsStock(p, v)) return unitsLeft(stock, pointId, p, v) ? <span className="stock-note pre">{pre}{t("made_to_order")}</span> : <span className="stock-note out">{pre}{t("baker_closed")}</span>;
  const q = stock[pointId]?.[stockKey(p.id, v)] ?? 0;
  if (q <= 0 || (v === "kg" && q < 100)) return <span className="stock-note out">{pre}{t("sold_out")}</span>;
  return <span className="stock-note">{pre}{v === "kg" ? t("left_w", { w: fmtWeight(q, lang) }) : t("left_n", { n: q })}</span>;
}

/** "Fresh until 3 Dec, 18:00" for what's in the chosen fridge (amber when under 6 hours). */
export function FreshNote({ p, v }: { p: Product; v: Choice }) {
  const { t, lang, pointId, stock } = useStore();
  if (!pointId || !needsStock(p, v) || !(stock[pointId]?.[stockKey(p.id, v)] > 0)) return null;
  const bb = freshUntil[`${pointId}|${p.id}|${v}`];
  if (!bb) return null;
  const soon = new Date(bb.replace(" ", "T") + "Z").getTime() - Date.now() < 6 * 3600_000;
  return <span className={`fresh-note ${soon ? "soon" : ""}`}>{t("fresh_until", { t: fmtStamp(bb, lang) })}</span>;
}

/** Product page: choose whole / portion / by weight, see weight and what's left, add to cart. */
export function VariantPicker({ p, available }: { p: Product; available: boolean }) {
  const { t, lang, add, pointId, stock } = useStore();
  const vs = choicesOf(p, stock, pointId);
  const [picked, setV] = useState<Choice>();
  const v = picked && vs.includes(picked) ? picked : vs[0] ?? "whole";
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const unit = unitOf(p, v);
  if (!unit) return null;
  const left = unitsLeft(stock, pointId, p, v);
  const by = stepOf(pointId, p, v); // by weight: 100 g, or a whole bag where the baker packed it
  const most = Math.floor(Math.min(99, left) / by) * by;
  const n = Math.max(by, Math.min(Math.ceil(qty / by) * by, Math.max(most, by)));
  const soldOut = left <= 0;
  const comp = compositions[p.id];
  const choose = (x: Choice) => { setV(x); setQty(x === "kg" ? 5 : 1); };

  return (
    <div className="variant-pick">
      {vs.length > 1 && <div className="vp-label">{t("how_buy")}</div>}
      <div className="vp-options" role="radiogroup">
        {vs.map((x) => {
          const u = unitOf(p, x)!;
          const s = saleOf(p.id);
          return (
            <button key={x} role="radio" aria-checked={v === x} className={`vp-opt ${v === x ? "on" : ""}`} onClick={() => choose(x)}>
              <span className="vp-name">{t(`v_${x}`)}</span>
              <b className="vp-price">{x === "kg" ? t("per_kg", { p: formatPrice(s.kgPrice!, lang) }) : formatPrice(u.price, lang)}</b>
              <span className="vp-weight">
                <Icon name="scale" size={13} />
                {(x === "whole" || x === "now") && fmtWeight(u.weightG, lang)}
                {x === "portion" && `${fmtWeight(u.weightG, lang)} · ${t("portion_of", { n: comp?.portions ?? "" })}`}
                {x === "kg" && `100 ${lang === "ru" || lang === "cy" ? "г" : "g"} = ${formatPrice(u.price, lang)}`}
              </span>
              <StockNote p={p} v={x} />
              <FreshNote p={p} v={x} />
            </button>
          );
        })}
      </div>
      {!pointId && <div className="vp-hint"><Icon name="pin" size={14} />{t("pick_point_stock")}</div>}

      <div className="vp-row">
        <div className="qty" aria-label={t("qty")}>
          <button onClick={() => setQty(n - by)} disabled={n <= by} aria-label={t("remove")}><Icon name="minus" size={16} /></button>
          <span>{v === "kg" ? fmtWeight(n * 100, lang) : n}</span>
          <button onClick={() => setQty(n + by)} disabled={n >= most} aria-label="+1"><Icon name="plus" size={16} /></button>
        </div>
        <div className="vp-total">
          <span>{t("total_weight")}</span>
          <b>{fmtWeight(unit.weightG ? unit.weightG * n : null, lang)}</b>
        </div>
      </div>

      <button
        className="btn block"
        disabled={!available || soldOut}
        onClick={() => { add(cartKey(p.id, v), n); setAdded(true); setTimeout(() => setAdded(false), 1200); }}
      >
        <Icon name={added ? "check" : "cart"} size={18} />
        {soldOut ? t("sold_out") : added ? t("added") : `${t("add")} · ${formatPrice(unit.price * n, lang)}`}
      </button>
    </div>
  );
}
