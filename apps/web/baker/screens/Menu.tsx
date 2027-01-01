"use client";

// The bakery's own cakes: put on sale or hide, change the price and how many can be baked a day.
import { Fragment, useEffect, useState } from "react";
import { api, type ApiProduct } from "@/lib/api";
import { useBaker } from "../state";
import { FirstCake, Ico, Loading, Photo, Price, Retry, Sheet, Stepper, Switch, Title, useWords } from "../ui";

const photoOf = (p: ApiProduct) => p.photos?.[0] ?? p.photo;
const statusOf = (p: ApiProduct) => p.review_status ?? "approved";

export function Menu() {
  const { products, loadProducts, tx, go, nav } = useBaker();
  useEffect(() => { loadProducts(); }, [loadProducts]);
  if (products === "failed") return <Retry again={loadProducts} />;
  if (!products) return <Loading />;
  const open = nav.sheet === "product" && products.find((p) => p.id === nav.id);
  return (
    <div className="ca-screen">
      <div className="ca-headrow ba-title"><Title>{tx("menu")}</Title>{!!products.length && <button className="ca-small" onClick={() => go({ s: "add" })}><Ico n="plus" size={18} w={2.8} />{tx("newCake")}</button>}</div>
      {products.map((p) => <Item key={p.id} p={p} />)}
      {!products.length && <FirstCake title />}
      {open && <Edit key={open.id} p={open} />}
    </div>
  );
}

function Item({ p }: { p: ApiProduct }) {
  const { tx, nameOf, sheet, go, run, loadProducts } = useBaker();
  const [on, setOn] = useState<boolean | null>(null); // shown at once, until the server has answered
  const st = statusOf(p), active = on ?? p.active;
  const flip = async () => { setOn(!active); await run(() => api(`/provider/products/${p.id}`, { method: "PATCH", body: { active: !active } })); await loadProducts(); setOn(null); };
  const note = st === "pending" ? tx("checking") : st === "rejected" ? [tx("notOk"), p.review_note].filter(Boolean).join(": ") : active ? [tx("onSale"), p.daily_limit && tx("perDay", { n: p.daily_limit })].filter(Boolean).join(" · ") : tx("hidden");
  return (
    <div className={`ba-item ${active && st !== "rejected" ? "" : "dim"}`}>
      <button className="ba-tap" onClick={() => (st === "approved" ? sheet("product", p.id) : go({ s: "add", id: p.id }))}>
        <Photo id={photoOf(p)} size={180} tall />
        <span className="txt"><b>{nameOf(p.name)}</b><Prices p={p} /><small className={st === "approved" ? (active ? "now" : "") : st === "pending" ? "later" : "ca-bad"}>{note}</small></span>
      </button>
      {st === "approved" && <Switch on={active} label={`${tx("onSale")}: ${nameOf(p.name)}`} flip={flip} />}
    </div>
  );
}
function Prices({ p }: { p: ApiProduct }) {
  const { tx } = useBaker();
  const { sum } = useWords();
  const all = [
    { id: "whole", text: p.sell_whole !== false && p.sell_whole !== 0 && sum(p.price) },
    { id: "slice", text: p.sell_portion && p.portion_price && tx("slice", { p: sum(p.portion_price) }) },
    { id: "kg", text: p.sell_kg && p.kg_price && tx("perKg", { p: sum(p.kg_price) }) },
  ].filter((x) => x.text);
  return <span>{all.map((x, i) => <Fragment key={x.id}>{i > 0 && " · "}<i>{x.text}</i></Fragment>)}</span>;
}

/** The things that change often. None of them needs a new check by CakeOut. */
function Edit({ p }: { p: ApiProduct }) {
  const { tx, nameOf, run, busy, back, replace, loadProducts } = useBaker();
  const whole = p.sell_whole !== false && p.sell_whole !== 0;
  const was = { price: String(p.price), slice: String(p.portion_price ?? ""), kg: String(p.kg_price ?? ""), limit: p.daily_limit ?? 0 };
  const [v, setV] = useState(was);
  const price = (k: "price" | "slice" | "kg") => ({ value: v[k], set: (x: string) => setV({ ...v, [k]: x }) });
  const body = { price: v.price !== was.price ? Number(v.price) : undefined, portion_price: v.slice !== was.slice ? Number(v.slice) : undefined, kg_price: v.kg !== was.kg ? Number(v.kg) : undefined, daily_limit: v.limit !== was.limit ? v.limit || null : undefined };
  const same = Object.values(body).every((x) => x === undefined);
  const save = () => run(async () => { if (!same) { await api(`/provider/products/${p.id}`, { method: "PATCH", body }); await loadProducts(); } back(); }, same ? undefined : tx("saved"));
  return (
    <Sheet title={nameOf(p.name)}>
      <div className="ba-head"><Photo id={photoOf(p)} size={180} tall /><div><small>{tx("ratingT")}</small><b>{p.ratings ? tx("rating", { r: p.rating ?? 0 }) : tx("noRating")}</b><Prices p={p} /></div></div>
      {whole && <Price label={tx("price")} {...price("price")} />}
      {!!p.sell_portion && <Price label={tx("slicePrice")} {...price("slice")} />}
      {!!p.sell_kg && <Price label={tx("kgPrice")} {...price("kg")} />}
      {whole && p.preorder && <div className="ca-headrow ba-line"><span><b>{tx("limitQ")}</b><small>{tx("limitSub")}</small></span><Stepper value={v.limit} label={v.limit || tx("noLimit")} min={0} max={500} less={() => setV({ ...v, limit: v.limit - 1 })} more={() => setV({ ...v, limit: v.limit + 1 })} /></div>}
      <div className="ca-rows"><button onClick={() => replace({ s: "add", id: p.id })}>{tx("editAll")}<Ico n="right" size={18} /></button></div>
      <button className="ca-btn" disabled={busy} onClick={save}>{tx("save")}</button>
    </Sheet>
  );
}
