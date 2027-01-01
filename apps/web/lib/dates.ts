// Date labels in the site's languages. Browsers often lack Uzbek locale data, so uz/cy use our own names.
import type { Lang, Readiness } from "./data";
import { toCyrillic } from "./translit";

const UZ_WD = ["Yak", "Dush", "Sesh", "Chor", "Pay", "Jum", "Shan"];
const UZ_MON = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"];

type Part = "weekday" | "day" | "month";

/** Format a YYYY-MM-DD day, e.g. fmtDay("2026-12-04", "uz", ["weekday", "day", "month"]) → "Pay, 4 dek". */
export function fmtDay(iso: string, lang: Lang, parts: Part[] = ["weekday", "day", "month"]): string {
  const d = new Date(iso + "T00:00:00");
  if (lang === "uz" || lang === "cy") {
    const bits: Record<Part, string> = { weekday: UZ_WD[d.getDay()], day: String(d.getDate()), month: UZ_MON[d.getMonth()] };
    const out = parts.length === 3 ? `${bits.weekday}, ${bits.day} ${bits.month}` : parts.map((p) => bits[p]).join(" ");
    return lang === "cy" ? toCyrillic(out) : out;
  }
  const opts: Intl.DateTimeFormatOptions = {};
  if (parts.includes("weekday")) opts.weekday = "short";
  if (parts.includes("day")) opts.day = "numeric";
  if (parts.includes("month")) opts.month = "short";
  return d.toLocaleDateString(lang === "en" ? "en-GB" : "ru-RU", opts);
}

/** "Tomorrow from 10:00"; for a day further away its date: "Mon, 4 Jan from 10:00". */
export const fmtReady = (r: Readiness, lang: Lang, t: (k: "ready_today" | "ready_tomorrow" | "ready_dayAfter" | "ready_later", v: Record<string, string>) => string) =>
  t(`ready_${r.key}`, { t: r.time, d: fmtDay(r.day, lang) });

/** Date + time for timestamps like "2026-12-01 19:54:11" (stored in UTC). */
export function fmtStamp(sqlUtc: string, lang: Lang): string {
  const d = new Date(sqlUtc.replace(" ", "T") + "Z");
  const time = d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return `${fmtDay(iso, lang, ["day", "month"])}, ${time}`;
}

const UZ_MON_FULL = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];

/** "2026-12" → "Dekabr 2026" / "декабрь 2026 г." / "December 2026". */
export function fmtMonth(ym: string, lang: Lang): string {
  const [y, m] = ym.split("-").map(Number);
  if (lang === "uz" || lang === "cy") {
    const s = `${UZ_MON_FULL[m - 1]} ${y}`;
    return lang === "cy" ? toCyrillic(s) : s;
  }
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(lang === "en" ? "en-GB" : "ru-RU", { month: "long", year: "numeric", timeZone: "UTC" });
}
