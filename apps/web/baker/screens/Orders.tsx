"use client";

// Orders from "new" to "collected", and what can be done with each.
import { useEffect, useRef } from "react";
import { useBaker, useOrders, type Nav } from "../state";
import type { TextKey } from "../texts";
import { Ico, Photo, Row, Sheet, Title, useWords } from "../ui";
import { ordersOf, type Order } from "../work";

const TABS: { id: string; text: TextKey; list: "fresh" | "baking" | "ready" | "done" }[] = [
  { id: "new", text: "fNew", list: "fresh" }, { id: "bake", text: "fBake", list: "baking" }, { id: "go", text: "fGo", list: "ready" }, { id: "done", text: "fDone", list: "done" },
];

export function Orders() {
  const { nav, replace, tx } = useBaker();
  const all = useOrders();
  const tab = TABS.find((t) => t.id === nav.tab) ?? TABS.find((t) => all[t.list].length) ?? TABS[0];
  const on = useRef<HTMLButtonElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: when another list is chosen
  useEffect(() => { on.current?.scrollIntoView({ inline: "center", block: "nearest" }); }, [tab.id]);
  return (
    <div className="ca-screen">
      <Title>{tx("orders")}</Title>
      <div className="ca-chips ba-filters">{TABS.map((t) => <button key={t.id} ref={t.id === tab.id ? on : null} aria-pressed={t.id === tab.id} onClick={() => replace({ s: "orders", tab: t.id })}>{tx(t.text)}{t.id !== "done" && <b>{all[t.list].length}</b>}</button>)}</div>
      {all[tab.list].map((o) => <Card key={o.id} o={o} />)}
      {!all[tab.list].length && <p className="ca-empty">{tx("noOrders")}</p>}
    </div>
  );
}

/** What became of an order that needs nothing more from the baker. */
function useOutcome() {
  const { tx } = useBaker();
  return (o: Order): { text: string; tone: string } => {
    const l = o.lines[0], doors = [...new Set(o.lines.flatMap((x) => x.doors?.split(", ") ?? []))].join(", ");
    if (o.status === "rejected") return { text: tx("rejected"), tone: "ca-bad" };
    if (l.order_status === "refunded" || o.lines.every((x) => x.refunded_qty >= x.qty)) return { text: tx("refunded"), tone: "ca-bad" };
    if (l.picked_up_at) return { text: [tx("collected"), l.rating && tx("stars", { n: l.rating })].filter(Boolean).join(", "), tone: "now" };
    return { text: doors ? tx("inside", { c: doors }) : tx("insideOld"), tone: "now" };
  };
}

function Card({ o }: { o: Order }) {
  const { sheet, due, placeOf } = useBaker();
  const { sum, what } = useWords();
  const outcome = useOutcome(), open = o.lines[0].waiting > 0, d = due(o.due), end = open ? null : outcome(o);
  return (
    <article className="ba-order">
      <button className="ba-tap" onClick={() => sheet("order", o.id)}>
        <Photo id={o.lines[0].photo} size={220} tall />
        <span className="txt">
          <span className="one"><small>№ {o.id}</small><b>{sum(o.total)}</b></span>
          <b>{what(o)}</b>
          <span className="at"><Ico n="pin" size={16} w={2.2} /><span>{placeOf(o.point)}</span></span>
          {end ? <span className={`at ${end.tone}`}><Ico n={end.tone === "now" ? "check" : "close"} size={16} w={2.6} /><span>{end.text}</span></span>
            : <span className={`at ${d.late ? "ca-bad" : "later"}`}><Ico n="clock" size={16} w={2.2} /><span>{d.text}</span></span>}
        </span>
      </button>
      {open && <Actions o={o} />}
    </article>
  );
}

function Actions({ o }: { o: Order }) {
  const { tx, answer, go, sheet, busy } = useBaker();
  const map: Nav = { s: "map", id: o.point };
  return <div className="ba-acts">{o.status === "new" ? <><button className="ca-btn" disabled={busy} onClick={() => answer(o, "accepted")}>{tx("accept")}</button><button className="ca-btn white" disabled={busy} onClick={() => sheet("reject", o.id)}>{tx("reject")}</button></>
    : o.status === "accepted" ? <button className="ca-btn" disabled={busy} onClick={() => answer(o, "ready")}>{tx("isReady")}</button>
    : <button className="ca-btn black" onClick={() => go(map)}>{tx("takeThere")}</button>}</div>;
}

const useOrder = () => { const { home, nav } = useBaker(); return ordersOf([...(home?.open ?? []), ...(home?.done ?? [])].filter((l) => l.id === nav.id))[0] as Order | undefined; };

/** Every line of one order. */
export function OrderSheet() {
  const { tx, due, placeOf } = useBaker();
  const { sum, kind, title, stamp } = useWords();
  const outcome = useOutcome(), o = useOrder();
  if (!o) return null;
  const open = o.lines.some((l) => l.waiting > 0), d = due(o.due), end = outcome(o);
  return (
    <Sheet title={tx("order", { id: o.id })}>
      <p className="ca-sub">{placeOf(o.point)} · {stamp(o.lines[0].paid_at)}</p>
      <p className={open ? (d.late ? "ca-bad" : "later") : end.tone}>{open ? d.text : end.text}</p>
      <div>{o.lines.map((l) => <Row key={`${l.product_id}|${l.variant}`} photo={l.photo} title={title(l)} sub={`${kind(l.variant, l.unit_weight_g)}${l.from_door ? ` · ${tx("sold")}` : ""}`}><b>{sum(l.price * (l.qty - l.refunded_qty))}</b></Row>)}</div>
      <div className="ca-total ba-total"><span>{tx("total")}</span><b>{sum(o.total)}</b></div>
      {open && <Actions o={o} />}
    </Sheet>
  );
}

export function RejectSheet() {
  const { tx, answer, back, busy } = useBaker();
  const o = useOrder();
  if (!o) return null;
  return (
    <Sheet title={tx("rejectQ")}>
      <p>{tx("rejectSub")}</p>
      <button className="ca-btn" disabled={busy} onClick={() => { back(); answer(o, "rejected"); }}>{tx("rejectYes")}</button>
      <button className="ca-btn soft" onClick={back}>{tx("rejectNo")}</button>
    </Sheet>
  );
}
