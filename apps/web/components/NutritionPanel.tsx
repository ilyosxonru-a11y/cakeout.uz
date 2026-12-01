"use client";

import { useState } from "react";
import { compositions, formatGrams, gramUnit, gramsFor, nutritionFor, type Basis } from "@/lib/composition";
import { useStore } from "@/lib/store";

export function NutritionPanel({ productId }: { productId: string }) {
  const { t, l, lang } = useStore();
  const c = compositions[productId];
  const [basis, setBasis] = useState<Basis>("portion");
  if (!c) return null;

  // Single-portion items (a cup of tiramisu): "portion" and "whole" are the same, so skip "whole".
  const bases: Basis[] = c.portions > 1 ? ["100g", "portion", "whole"] : ["100g", "portion"];
  const n = nutritionFor(c, basis);
  const label = (b: Basis) =>
    `${t(b === "100g" ? "per_100g" : b === "portion" ? "per_portion" : "per_whole")}${b === "100g" ? "" : ` · ${formatGrams(gramsFor(c, b), lang)}`}`;

  // Share of calories from each macro, for the bar.
  const kp = (n?.protein ?? 0) * 4, kf = (n?.fat ?? 0) * 9, kc = (n?.carbs ?? 0) * 4, total = kp + kf + kc || 1;

  return (
    <div className="comp">
      <section className="comp-block">
        <h2>{t("ingredients")}</h2>
        <p>{l(c.ingredients)}</p>
        <div className="allergens">
          <span className="meta">{t("allergens")}:</span>
          {c.allergens.map((a) => (
            <span key={a} className="allergen">{t(`a_${a}`)}</span>
          ))}
        </div>
      </section>

      {n && (
      <section className="comp-block">
        <div className="comp-head">
          <h2>{t("nutrition")}</h2>
          {c.portions > 1 && (
            <span className="meta">{t("portions_info", { n: c.portions, g: formatGrams(gramsFor(c, "portion"), lang) })}</span>
          )}
        </div>
        <div className="seg" role="tablist">
          {bases.map((b) => (
            <button key={b} role="tab" aria-selected={basis === b} className={basis === b ? "on" : ""} onClick={() => setBasis(b)}>
              {label(b)}
            </button>
          ))}
        </div>
        <div className="kcal">
          <strong>{n.kcal.toLocaleString("ru-RU")}</strong> <span>{t("kcal")}</span>
        </div>
        <div className="macro-bar" aria-hidden>
          <span style={{ width: `${(kp / total) * 100}%`, background: "#7fb7a4" }} />
          <span style={{ width: `${(kf / total) * 100}%`, background: "#f2b45a" }} />
          <span style={{ width: `${(kc / total) * 100}%`, background: "#e0607e" }} />
        </div>
        <div className="macros">
          <div><i style={{ background: "#7fb7a4" }} />{t("protein")}<b>{n.protein} {gramUnit(lang)}</b></div>
          <div><i style={{ background: "#f2b45a" }} />{t("fat")}<b>{n.fat} {gramUnit(lang)}</b></div>
          <div><i style={{ background: "#e0607e" }} />{t("carbs")}<b>{n.carbs} {gramUnit(lang)}</b></div>
        </div>
        <p className="demo">{t("nutrition_note")}</p>
      </section>
      )}
    </div>
  );
}
