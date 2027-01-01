"use client";

// Finding something: the catalog with search, and one product.
import { useRef, useState } from "react";
import { compositions } from "@/lib/composition";
import { formatPrice, productById, products } from "@/lib/data";
import { cartKey, fmtWeight, needsStock, unitOf, type Choice } from "@/lib/sale";
import { toCyrillic } from "@/lib/translit";
import { useStore } from "@/lib/store";
import { inType, TYPES } from "../config";
import { kindOf, useApp, useProducts } from "../state";
import { Card, Heart, Ico, photosOf, Pic, Stepper, Title } from "../ui";

const plain = (s: string) => s.toLowerCase().replace(/['‘’ʻʼ`]/g, "").replace(/ё/g, "е");

export function Catalog() {
  const { l, catalogStatus, retryCatalog } = useStore();
  const { on, tx, nav } = useApp();
  const { info } = useProducts();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState(nav.cat ?? "all");
  const words = plain(q).split(/\s+/).filter(Boolean);
  const list = products.map((p) => ({ p, i: info(p) })).filter(({ p, i }) => !i.gone && (cat === "all" || (cat === "ready" ? i.ready : inType(p, cat)))
    && words.every((w) => plain(`${p.name.uz} ${toCyrillic(p.name.uz)} ${p.name.ru} ${p.name.en} ${i.baker}`).includes(w)))
    .sort((a, b) => Number(b.i.ready) - Number(a.i.ready));
  const chips = [{ id: "all", name: tx("cAll") }, { id: "ready", name: tx("ready") }, ...TYPES.filter((t) => products.some((p) => inType(p, t.id))).map((t) => ({ id: t.id, name: l(t.label) }))];
  const waiting = catalogStatus === "loading";
  return (
    <div className="ca-screen">
      <Title>{tx("catalog")}</Title>
      {on("search") && <label className="ca-search"><Ico n="search" size={22} /><input type="search" autoFocus={nav.v === "search"} enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx("searchHint")} aria-label={tx("search")} /></label>}
      <div className="ca-chips">{chips.map((c) => <button key={c.id} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{c.name}</button>)}</div>
      {catalogStatus === "error" ? <div className="ca-empty"><p>{tx("offline")}</p><button className="ca-btn" onClick={retryCatalog}>{tx("retry")}</button></div>
        : waiting ? <p className="ca-empty">{tx("loading")}…</p>
        : !list.length ? <p className="ca-empty">{tx("nothing")}</p>
        : <div className="ca-grid">{list.map(({ p }) => <Card key={p.id} p={p} />)}</div>}
    </div>
  );
}

export function Product() {
  const { l, lang, add, cart, catalogStatus, showToast } = useStore();
  const { on, tx, nav, back, go, sheet } = useApp();
  const { info, left, price, choices: choicesFor, bakeWhen, step: stepFor, first } = useProducts();
  const p = productById(nav.id ?? "");
  const [picked, setPicked] = useState<Choice | undefined>(nav.v as Choice | undefined);
  const [count, setCount] = useState<number | null>(null);
  if (!p) return <div className="ca-screen"><p className="ca-empty">{tx(catalogStatus === "loading" ? "loading" : "nothing")}</p><button className="ca-btn" onClick={() => go({ s: "catalog" })}>{tx("catalog")}</button></div>;
  const i = info(p), c = compositions[p.id];
  const choices = choicesFor(p);
  const v = picked && choices.includes(picked) ? picked : choices.includes(i.v) ? i.v : choices[0];
  const key = v && cartKey(p.id, v), step = v ? stepFor(p, v) : 1;
  const max = v ? Math.floor(Math.min(99, left(p, v) - (cart[key!] ?? 0)) / step) * step : 0;
  const n = Math.max(step, Math.min(count ?? (v ? first(p, v) : 1), Math.max(step, max)));
  const unit = v && unitOf(p, v)!;
  return (
    <div className="ca-product">
      <div className="ca-hero">
        <Gallery p={p} name={i.name} />
        <button className="ca-round" aria-label={tx("back")} onClick={back}><Ico n="back" size={22} w={2.4} /></button>
        <Heart id={p.id} name={i.name} />
      </div>
      <div className="ca-screen">
        <Title>{l(p.name)}</Title>
        <p className="ca-sub">{i.baker}{on("rating") && p.ratings ? <span className="ca-rating"><Ico n="star" size={16} fill="currentColor" /> {p.rating} ({p.ratings})</span> : null}</p>
        <p className="ca-desc">{l(p.description)}</p>
        {!!choices.length && <div className="ca-choices">{choices.map((x) => {
          const u = unitOf(p, x)!, now = needsStock(p, x), few = left(p, x);
          return <button key={x} aria-pressed={x === v} onClick={() => { setPicked(x); setCount(null); }}><b>{tx(kindOf(x))}</b><small>{x === "kg" ? tx("per100") : fmtWeight(u.weightG, lang)}</small><b>{price(p, x)}</b><span className={now ? "now" : "later"}>{!now ? bakeWhen(p) : x === "now" || x === "kg" || few > 3 ? tx("ready") : tx("left", { n: few })}</span></button>;
        })}</div>}
        {c && <><h2 className="ca-h3">{tx("inside")}</h2><p>{l(c.ingredients)}</p>{!!c.allergens.length && <p className="ca-allergy">{tx("allergy", { x: c.allergens.map((a) => tx(a)).join(", ") })}</p>}</>}
      </div>
      <div className="ca-bar">
        {!v || max < step
          ? <button className="ca-btn grey" onClick={() => sheet("fridge")}>{tx("gone")}<small>{tx("chooseOther")}</small></button>
          : <><Stepper value={n} max={max} label={v === "kg" ? fmtWeight(n * 100, lang) : String(n)} min={step} less={() => setCount(Math.max(step, n - step))} more={() => setCount(n + step)} />
            <button className="ca-btn" onClick={() => { add(key!, n); showToast(tx("added")); back(); }}>{tx("add")} · {formatPrice(unit!.price * n, lang)}</button></>}
      </div>
    </div>
  );
}

/** All photos of a product; swipe for the next one. */
function Gallery({ p, name }: { p: NonNullable<ReturnType<typeof productById>>; name: string }) {
  const row = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const all = photosOf(p);
  return (
    <>
      <div ref={row} className="ca-gallery" onScroll={() => { const r = row.current; if (r) setAt(Math.round(r.scrollLeft / r.clientWidth)); }}>{all.map((id, n) => <Pic key={id} p={p} n={n} first={!n} size={900} alt={n ? `${name} ${n + 1}` : name} />)}</div>
      {all.length > 1 && <div className="ca-dots">{all.map((id, n) => <button key={id} aria-label={`${n + 1} / ${all.length}`} aria-current={n === at} onClick={() => row.current?.scrollTo({ left: n * row.current.clientWidth, behavior: "smooth" })} />)}</div>}
    </>
  );
}
