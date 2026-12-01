"use client";

import { formatPrice } from "@/lib/data";
import { fmtMonth } from "@/lib/dates";
import { useStore } from "@/lib/store";

export type Column<T> = { key: keyof T & string; label: string; strong?: boolean; muted?: boolean };

/** Month-by-month money table, newest month first; months with no activity are hidden. */
export function MonthlyTable<T extends { month: string }>({ rows, columns, empty }: { rows: T[]; columns: Column<T>[]; empty: string }) {
  const { t, lang } = useStore();
  const shown = [...rows].reverse().filter((r) => columns.some((c) => Number(r[c.key]) !== 0));
  if (!shown.length) return <p className="muted">{empty}</p>;
  return (
    <div className="mt-wrap">
      <table className="bal-table mt">
        <thead>
          <tr><th>{t("mo_month")}</th>{columns.map((c) => <th key={c.key} className="num">{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.month}>
              <td><b>{fmtMonth(r.month, lang)}</b></td>
              {columns.map((c) => (
                <td key={c.key} className={`num ${c.muted ? "muted" : ""}`}>
                  {c.strong ? <b>{formatPrice(Number(r[c.key]), lang)}</b> : formatPrice(Number(r[c.key]), lang)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
