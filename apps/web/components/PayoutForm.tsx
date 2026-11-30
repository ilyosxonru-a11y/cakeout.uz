"use client";

import { useState, type ReactNode } from "react";
import { useStore } from "@/lib/store";
import type { Key } from "@/lib/i18n";

export type PayoutMethod = "bank" | "click" | "payme";
export type MaskedPayout = { method: string; holder: string; account?: string; mfo?: string; phone?: string } | null;

/** Bank account or Click/Payme wallet. Card numbers are deliberately not collected. */
export function PayoutForm({ onSubmit, children, submitLabel }: {
  onSubmit: (method: PayoutMethod, details: Record<string, string>) => Promise<string | null>; // returns an error code
  children?: ReactNode; // extra fields above (e.g. owner name)
  submitLabel?: string;
}) {
  const { t } = useStore();
  const [method, setMethod] = useState<PayoutMethod>("bank");
  const [d, setD] = useState({ holder: "", account: "", mfo: "", inn: "", phone: "+998 " });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value });

  const submit = async () => {
    setErr(null);
    setBusy(true);
    const details: Record<string, string> = method === "bank" ? { holder: d.holder, account: d.account, mfo: d.mfo, inn: d.inn } : { holder: d.holder, phone: d.phone };
    const code = await onSubmit(method, details);
    setBusy(false);
    if (code) setErr(code);
  };

  return (
    <form className="pd-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      {children}
      <label>{t("po_method")}</label>
      <div className="seg" style={{ margin: 0 }}>
        {(["bank", "click", "payme"] as const).map((m) => (
          <button type="button" key={m} className={method === m ? "on" : ""} onClick={() => setMethod(m)}>{t(`po_${m}`)}</button>
        ))}
      </div>
      <label>{t("po_holder")}<input required value={d.holder} onChange={set("holder")} autoComplete="name" /></label>
      {method === "bank" ? (
        <>
          <label>{t("po_account")}<input required inputMode="numeric" value={d.account} onChange={set("account")} placeholder="2020 8000 •••• •••• ••••" /></label>
          <div className="pd-grid two">
            <label>{t("po_mfo")}<input required inputMode="numeric" value={d.mfo} onChange={set("mfo")} placeholder="00014" /></label>
            <label>{t("po_inn")}<input required inputMode="numeric" value={d.inn} onChange={set("inn")} /></label>
          </div>
        </>
      ) : (
        <label>{t("po_phone")}<input required inputMode="tel" value={d.phone} onChange={set("phone")} /></label>
      )}
      {err && <div className="notice">{t(`po_err_${err}` as Key) || err}</div>}
      <button className="btn" disabled={busy}>{submitLabel ?? t("save")}</button>
    </form>
  );
}

export function PayoutSummary({ p }: { p: MaskedPayout }) {
  const { t } = useStore();
  if (!p) return null;
  const label = p.method === "bank" ? t("po_bank") : p.method === "click" ? t("po_click") : p.method === "payme" ? t("po_payme") : p.method;
  return (
    <span className="payout-summary">
      <b>{label}</b> · {p.holder}{p.account ? ` · ${p.account}` : ""}{p.mfo ? ` · MFO ${p.mfo}` : ""}{p.phone ? ` · ${p.phone}` : ""}
    </span>
  );
}
