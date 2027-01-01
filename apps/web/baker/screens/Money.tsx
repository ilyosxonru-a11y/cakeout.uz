"use client";

// What the bakery earned in the last seven days, what the fees took, and where the money goes.
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { L10n } from "@/lib/data";
import { fmtDay, fmtMonth } from "@/lib/dates";
import type { Key } from "@/lib/i18n";
import type { Variant } from "@/lib/sale";
import { useStore } from "@/lib/store";
import { useBaker } from "../state";
import { Chips, Field, Ico, Loading, Retry, Row, Sheet, Title, useWords } from "../ui";

type Sales = { days: { day: string; net: number; orders: number }[]; net: number; cakeout: number; fridge: number; sales: number; best: { product_id: string; variant: Variant; name: L10n; photo: string; n: number; sum: number }[]; nextPayout: number };
type Month = { month: string; sales: number; net: number; paidOut: number };

export function Money() {
  const { lang } = useStore();
  const { tx, me, home, nameOf, sheet, nav } = useBaker();
  const { sum, amount } = useWords();
  const [s, setS] = useState<Sales | null>(null);
  const [months, setMonths] = useState<Month[]>([]);
  const [failed, setFailed] = useState(false);
  const [day, setDay] = useState(6);
  const load = useCallback(() => Promise.all([api<Sales>("/provider/sales?days=7"), api<Month[]>("/provider/monthly")]).then(([a, b]) => { setS(a); setMonths(b); setFailed(false); }).catch(() => setFailed(true)), []);
  useEffect(() => { load(); }, [load]);
  if (failed && !s) return <Retry again={load} />;
  if (!s) return <Loading />;
  const top = Math.max(1, ...s.days.map((d) => d.net)), on = s.days[day], past = [...months].reverse().filter((m) => m.sales || m.net || m.paidOut);
  const share = (n: number) => (s.sales ? `, ${(Math.round((n / s.sales) * 1000) / 10).toLocaleString(lang === "en" ? "en" : "ru")}%` : "");
  return (
    <div className="ca-screen">
      <Title>{tx("money")}</Title>
      <p className="ca-sub">{tx("last7")}</p>
      <div className="ba-sum">{sum(s.net)}</div>
      {s.net ? <>
        <div className="ca-headrow ba-h"><b>{fmtDay(on.day, lang)}</b><b aria-live="polite">{sum(on.net)}</b></div>
        <div className="ba-bars">{s.days.map((d, i) => <button key={d.day} aria-pressed={i === day} aria-label={`${fmtDay(d.day, lang)}: ${sum(d.net)}`} onClick={() => setDay(i)}><span style={{ height: `${d.net ? Math.max(2, (d.net / top) * 100) : 0}%` }} /><small>{fmtDay(d.day, lang, ["weekday"])}</small></button>)}</div>
        <dl className="ba-list"><div><dt>{tx("salesSum")}</dt><dd><b>{sum(s.sales)}</b></dd></div><div><dt>{tx("feeCakeout", { p: share(s.cakeout) })}</dt><dd>−{sum(s.cakeout)}</dd></div><div><dt>{tx("feeFridge", { p: share(s.fridge) })}</dt><dd>−{sum(s.fridge)}</dd></div></dl>
      </> : <p className="ca-sub ba-h">{tx("noSales")}</p>}
      <div className="ca-good ba-next"><Ico n="check" size={24} w={2.6} /><span><b>{tx("nextPay", { s: sum(s.nextPayout) })}</b>{tx("nextPaySub")}</span></div>
      <div className="ca-rows"><button onClick={() => sheet("payout")}>{tx("payAccount")}<span>{home?.bakery.test ? tx("sample") : <Account p={me?.supplier?.payout} />}</span></button></div>
      {!!s.best.length && <><h2 className="ca-h2 ba-h">{tx("best")}</h2>{s.best.map((b) => <Row key={`${b.product_id}|${b.variant}`} photo={b.photo} title={nameOf(b.name)} sub={sum(b.sum)}><b>{amount(b.variant, b.variant === "kg" ? b.n * 100 : b.n)}</b></Row>)}</>}
      <h2 className="ca-h2 ba-h">{tx("months")}</h2>
      {past.map((m) => <dl key={m.month} className="ba-list"><div><dt><b>{fmtMonth(m.month, lang)}</b></dt></div><div><dt>{tx("salesSum")}</dt><dd>{sum(m.sales)}</dd></div><div><dt>{tx("toYou")}</dt><dd><b>{sum(m.net)}</b></dd></div><div><dt>{tx("paidOut")}</dt><dd>{sum(m.paidOut)}</dd></div></dl>)}
      {!past.length && <p className="ca-sub">{tx("monthsNone")}</p>}
      {nav.sheet === "payout" && <PayoutSheet />}
    </div>
  );
}

type Payout = { method: string; holder: string; account?: string; phone?: string } | null | undefined;
/** The server sends account numbers with all but the last digits hidden. */
export function Account({ p }: { p: Payout }) {
  const { t } = useStore();
  return <>{p && [["bank", "click", "payme"].includes(p.method) ? t(`po_${p.method}` as Key) : p.method, p.account ?? p.phone].filter(Boolean).join(" · ")}</>;
}

export function PayoutSheet() {
  const { tx, back } = useBaker();
  return <Sheet title={tx("payAccount")}><p className="ca-sub">{tx("paySub")}</p><PayForm done={back} /></Sheet>;
}

/** A bank account or a Click or Payme wallet. Card numbers are not asked for. */
export function PayForm({ done }: { done?: () => void }) {
  const { t } = useStore();
  const { run, busy, loadMe, tx, me } = useBaker();
  const [how, setHow] = useState<"bank" | "click" | "payme">("bank");
  const [d, setD] = useState({ holder: me?.supplier?.payout?.holder ?? "", account: "", mfo: "", inn: "", phone: "+998 " });
  const field = (k: keyof typeof d, label: Key) => <Field label={t(label)} value={d[k]} required onChange={(e) => setD({ ...d, [k]: e.target.value })} inputMode={k === "holder" ? "text" : k === "phone" ? "tel" : "numeric"} />;
  const save = () => run(async () => {
    await api("/provider/payout", { method: "PUT", body: { method: how, details: how === "bank" ? { holder: d.holder, account: d.account, mfo: d.mfo, inn: d.inn } : { holder: d.holder, phone: d.phone } } });
    await loadMe();
    done?.();
  }, tx("saved"));
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      <Chips all={(["bank", "click", "payme"] as const).map((id) => ({ id, name: t(`po_${id}`) }))} on={(id) => id === how} flip={setHow} />
      {field("holder", "po_holder")}
      {how === "bank" ? <>{field("account", "po_account")}<div className="ba-two">{field("mfo", "po_mfo")}{field("inn", "po_inn")}</div></> : field("phone", "po_phone")}
      <button className="ca-btn" disabled={busy}>{tx("save")}</button>
    </form>
  );
}
