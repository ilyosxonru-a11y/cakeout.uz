"use client";

// Building blocks of the bakery screens. Icons, photos, panels, the map and sign-in are shared with the customer app: see ../kit.
import { useLayoutEffect, useRef, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";
import { Ico } from "@/kit/icons";
import { Panel } from "@/kit/Panel";
import { Photo } from "@/kit/ui";
import { formatPrice } from "@/lib/data";
import { fmtStamp } from "@/lib/dates";
import { fmtWeight, type Variant } from "@/lib/sale";
import { useStore } from "@/lib/store";
import { useBaker } from "./state";
import type { Line, Order } from "./work";

export { Ico, Photo };
export { Stepper, Title } from "@/kit/ui";

/** Prices, weights and amounts in the baker's language. */
export function useWords() {
  const { lang } = useStore();
  const { tx, nameOf } = useBaker();
  const sum = (n: number) => formatPrice(n, lang), weight = (g: number) => fmtWeight(g, lang);
  const left = (l: Line) => l.qty - l.refunded_qty;
  /** "Napoleon", "Napoleon × 2", "Halva, 500 g" */
  const title = (l: Line) => `${nameOf(l.name)}${l.variant === "kg" ? `, ${weight(left(l) * 100)}` : left(l) > 1 ? ` × ${left(l)}` : ""}`;
  return {
    sum, weight, title,
    /** "Butun, 1,3 kg" · "Porsiya, 150 g" · "Vaznga" */
    kind: (v: Variant, g?: number | null) => `${tx(v)}${g && v !== "kg" ? `, ${weight(g)}` : ""}`,
    /** Units are pieces, or grams for things sold by weight. */
    amount: (v: Variant, units: number) => (v === "kg" ? weight(units) : tx("pcs", { n: units })),
    /** What an order is called in a list: its first product, and how many more there are. */
    what: (o: Order) => `${title(o.lines[0])}${o.lines.length > 1 ? ` ${tx("andMore", { n: o.lines.length - 1 })}` : ""}`,
    stamp: (utc: string) => fmtStamp(utc, lang),
  };
}

/** A panel over the screen; the phone's back button closes it. */
export function Sheet({ title, children }: { title: string; children: ReactNode }) {
  const { back, tx } = useBaker();
  return <Panel title={title} close={tx("close")} onClose={back}>{children}</Panel>;
}

/** The heading of a screen that is reached from another one. */
export function BackRow({ title, onBack, children }: { title: string; onBack?: () => void; children?: ReactNode }) {
  const { back, tx } = useBaker();
  return <div className="ca-backrow"><button className="ca-round" aria-label={tx("back")} onClick={onBack ?? back}><Ico n="back" size={22} w={2.4} /></button><h1 className="ca-h2">{title}</h1>{children}</div>;
}

/** An input with its name above it. */
export const Field = ({ label, hint, ...input }: { label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) => <label className="ba-field"><span>{label}</span><input {...input} />{hint && <small>{hint}</small>}</label>;
export const Area = ({ label, hint, ...input }: { label: string; hint?: string } & TextareaHTMLAttributes<HTMLTextAreaElement>) => <label className="ba-field"><span>{label}</span><textarea rows={2} {...input} />{hint && <small>{hint}</small>}</label>;

/** A price: "195 000" while typing. `value` holds the digits only. */
export function Price({ label, value, set }: { label: string; value: string; set: (digits: string) => void }) {
  const input = useRef<HTMLInputElement>(null), right = useRef<number | null>(null); // digits to the right of the cursor: it stays there when spaces come and go
  const shown = value.replace(/\B(?=(\d{3})+$)/g, "\u00a0");
  useLayoutEffect(() => {
    if (right.current === null) return;
    let i = shown.length;
    for (let n = right.current; n > 0 && i > 0; ) if (/\d/.test(shown[--i])) n--;
    input.current?.setSelectionRange(i, i);
    right.current = null;
  });
  return <label className="ba-field"><span>{label}</span><input ref={input} inputMode="numeric" value={shown} onChange={(e) => { const v = e.target.value; right.current = v.slice(e.target.selectionStart ?? v.length).replace(/\D/g, "").length; set(v.replace(/\D/g, "").replace(/^0+/, "").slice(0, 8)); }} /></label>;
}

export const Switch = ({ on, label, flip }: { on: boolean; label: string; flip: () => void }) => <button type="button" className="ba-switch" role="switch" aria-checked={on} aria-label={label} onClick={flip}><span /></button>;

/** Choices of which one or several can be on. */
export const Chips = <V extends string>({ all, on, flip }: { all: { id: V; name: string }[]; on: (id: V) => boolean; flip: (id: V) => void }) => (
  <div className="ba-chips">{all.map((a) => <button type="button" key={a.id} aria-pressed={on(a.id)} onClick={() => flip(a.id)}>{a.name}</button>)}</div>
);

/** Photo, two lines of text, and something at the end. */
export const Row = ({ photo, title, sub, children }: { photo: string | null | undefined; title: ReactNode; sub?: ReactNode; children?: ReactNode }) => (
  <div className="ba-row"><Photo id={photo} size={130} /><span className="txt"><b>{title}</b>{sub && <small>{sub}</small>}</span>{children}</div>
);

/** A new bakery has nothing to sell yet: straight to the camera. */
export function FirstCake({ title }: { title?: boolean }) {
  const { tx, go } = useBaker();
  return <div className="ba-first">{title && <h2 className="ca-h2">{tx("firstT")}</h2>}<p>{tx("firstSub")}</p><button className="ca-btn" onClick={() => go({ s: "add" })}><Ico n="camera" size={22} />{tx("newCake")}</button></div>;
}

export const Loading = () => { const { tx } = useBaker(); return <div className="ca-screen" role="status" aria-label={tx("loading")}><div className="ba-bone wait" /><div className="ba-bone big wait" /><div className="ba-bone wait" /><div className="ba-bone wait" /></div>; };

/** Nothing could be loaded: say so, and let them try again. */
export const Retry = ({ again }: { again: () => void }) => { const { tx } = useBaker(); return <div className="ca-empty"><p>{tx("offline")}</p><button className="ca-btn" onClick={again}>{tx("retry")}</button></div>; };
