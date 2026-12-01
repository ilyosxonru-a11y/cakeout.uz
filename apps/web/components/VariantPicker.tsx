"use client";

import { useState } from "react";
import { formatPrice, type Product } from "@/lib/data";
import { compositions } from "@/lib/composition";
import { cartKey, fmtWeight, freshUntil, needsStock, saleOf, stockKey, unitOf, unitsLeft, variantsOf, type Variant } from "@/lib/sale";
import { fmtStamp } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { Icon } from "./Icon";

/** "3 left" / "1.2 kg left" / "Sold out" / "Baked for you" for one variant at the chosen fridge. */
export function StockNote({ p, v, labelled }: { p: Product; v: Variant; labelled?: boolean }) {
  const { t, lang, pointId, stock } = useStore();
  if (!pointId) return null;
  const pre = labelled ? `${t(`v_${v}`)}: ` : "";
  if (!needsStock(p, v)) return <span className="stock-note pre">{pre}{t("made_to_order")}</span>;
  const q = stock[pointId]?.[stockKey(p.id, v)] ?? 0;
  if (q <= 0 || (v === "kg" && q < 100)) return <span className="stock-note out">{pre}{t("sold_out")}</span>;
  return <span className="stock-note">{pre}{v === "kg" ? t("left_w", { w: fmtWeight(q, lang) }) : t("left_n", { n: q })}</span>;
}

/** "Fresh until 3 Dec, 18:00" for what's in the chosen fridge (amber when under 6 hours). */
export function FreshNote({ p, v }: { p: Product; v: Variant }) {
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
  const vs = variantsOf(p);
  const [v, setV] = useState<Variant>(vs[0] ?? "whole");
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const unit = unitOf(p, v);
  if (!unit) return null;
  const left = unitsLeft(stock, pointId, p, v);
  const step = v === "kg" ? 100 : 1; // grams per unit on screen
  const n = Math.max(1, Math.min(qty, left === Infinity ? 99 : Math.max(left, 1)));
  const soldOut = left <= 0;
  const comp = compositions[p.id];
  const choose = (x: Variant) => { setV(x); setQty(x === "kg" ? 5 : 1); };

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
                {x === "whole" && fmtWeight(u.weightG, lang)}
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
          <button onClick={() => setQty(n - 1)} disabled={n <= 1} aria-label={t("remove")}><Icon name="minus" size={16} /></button>
          <span>{v === "kg" ? fmtWeight(n * step, lang) : n}</span>
          <button onClick={() => setQty(n + 1)} disabled={n >= left} aria-label="+1"><Icon name="plus" size={16} /></button>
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
