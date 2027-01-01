"use client";

// The first screen: answer the next order, what to bake, where to go.
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { fmtDay } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { useBaker, useOrders } from "../state";
import { FirstCake, Ico, Photo, Row, useWords } from "../ui";
import { bakeList, trips } from "../work";

export function Today() {
  const { lang } = useStore();
  const { home, tx, go, sheet, run, loadHome, answer, due, placeOf, nameOf, busy, owner, products, loadProducts, telegram } = useBaker();
  const { fresh } = useOrders();
  const { kind, weight, sum, what, amount } = useWords();
  const h = home!, b = h.bakery, o = fresh[0], bake = bakeList(h.open, h.today), go_ = trips(h).filter((t) => t.n).sort((x, y) => y.n - x.n);
  const unfinished = h.items.find((i) => i.mine && (i.status === "loading" || i.status === "removing"));
  const [closed, setClosed] = useState<boolean | null>(null); // shown at once, until the server has answered
  const shut = closed ?? b.closed;
  const quiet = owner && !h.open.length && !h.done.length; // perhaps a new bakery: does it have a cake yet?
  useEffect(() => { if (quiet) loadProducts(); }, [quiet, loadProducts]);
  const noCakes = quiet && Array.isArray(products) && !products.length;
  const flip = async () => {
    setClosed(!shut);
    await run(() => api("/provider/settings", { method: "PATCH", body: { closed: !shut } }), tx(shut ? "openToast" : "closedToast"));
    await loadHome();
    setClosed(null);
  };
  return (
    <div className="ca-screen">
      <header className="ba-top">
        <button className="ba-me" aria-label={`${tx("profile")}: ${b.name}`} onClick={() => go({ s: "profile" })}>
          <Photo id={b.photo} size={100} />
          <span><b>{b.name}</b><small>{[b.rating && tx("rating", { r: b.rating.toLocaleString(lang === "en" ? "en" : "ru") }), tx("customers", { n: b.customers })].filter(Boolean).join(" · ")}</small></span>
        </button>
        <button className={`ba-open ${shut ? "off" : ""}`} aria-pressed={!shut} disabled={busy} onClick={flip}><i />{tx(shut ? "closed" : "open")}</button>
      </header>
      {shut && <p className="ba-note">{tx("closedNote")}</p>}
      {unfinished && <button className="ba-note act" onClick={() => go({ s: "load", id: unfinished.point_id })}><span>{tx("doorLeft", { c: unfinished.label })}<small>{tx("finishIt")}</small></span><Ico n="right" size={20} w={2.4} /></button>}

      <h1 className="ca-h1">{noCakes ? tx("firstT") : fresh.length ? tx("newN", { n: fresh.length }) : tx("newNone")}</h1>
      {noCakes ? <FirstCake /> : o ? (
        <section className="ba-new" key={o.id}>
          <button className="pic" onClick={() => sheet("order", o.id)}>
            <Photo id={o.lines[0].photo} size={760} />
            <span className={`ba-tag ${due(o.due).late ? "late" : ""}`}><Ico n="clock" size={18} w={2.2} />{due(o.due).text}</span>
            <span className="txt"><b>{what(o)}</b><span>{[o.lines[0].unit_weight_g && o.lines[0].variant !== "kg" && weight(o.lines[0].unit_weight_g), sum(o.total), placeOf(o.point)].filter(Boolean).join(" · ")}</span></span>
          </button>
          <div className="ba-acts"><button className="ca-btn" disabled={busy} onClick={() => answer(o, "accepted")}><Ico n="check" size={20} w={2.8} />{tx("accept")}</button><button className="ca-btn soft" disabled={busy} onClick={() => sheet("reject", o.id)}>{tx("reject")}</button></div>
        </section>
      ) : <p className="ca-good">{tx(telegram ? "answered" : "answeredHere")}</p>}

      {(bake.length ? bake : [{ day: h.tomorrow, items: [], n: 0 }]).map((d) => (
        <section key={d.day}>
          <div className="ca-headrow ba-h"><h2 className="ca-h2">{d.day === h.today ? tx("bakeToday") : d.day === h.tomorrow ? tx("bakeTomorrow") : tx("bakeDay", { d: fmtDay(d.day, lang, ["day", "month"]) })}</h2>{!!d.n && <span className="ca-sub">{tx("totalN", { n: d.n })}</span>}</div>
          {d.items.map((x) => (
            <button key={x.key} className="ba-tap" onClick={() => go({ s: "orders", tab: "bake" })}>
              <Row photo={x.line.photo} title={nameOf(x.line.name)} sub={`${kind(x.line.variant, x.line.unit_weight_g)} · ${x.points.map(placeOf).join(", ")}`}><span className="ba-count">{x.line.variant === "kg" ? amount("kg", x.n) : x.n}</span></Row>
            </button>
          ))}
          {!d.items.length && <p className="ca-sub">{tx("bakeNone")}</p>}
        </section>
      ))}

      <h2 className="ca-h2 ba-h">{tx("bring")}</h2>
      {go_.map((t) => (
        <button key={t.fridge.id} className="ba-trip" onClick={() => go({ s: "map", id: t.fridge.id })}>
          <span className="dot"><Ico n="pin" /></span>
          <span className="txt"><b>{nameOf(t.fridge.name)}</b><small>{[t.orders && tx("nOrders", { n: t.orders }), t.sale && tx("nSale", { n: t.sale }), t.out && tx("nOut", { n: t.out })].filter(Boolean).join(", ")}</small></span>
          <Ico n="right" size={20} w={2.4} />
        </button>
      ))}
      {!go_.length && <p className="ca-sub">{tx("bringNone")}</p>}
    </div>
  );
}
