"use client";

// The home page: a list of sections. Their order and on/off come from the design config.
import Link from "next/link";
import type { ReactNode } from "react";
import { categories, LANGS, pointById, products, type Lang, type Product } from "@/lib/data";
import { cartKey } from "@/lib/sale";
import { useStore } from "@/lib/store";
import { HOME, type SectionId } from "../config";
import { LIVE, useApp, useProducts } from "../state";
import { Ico, Pic } from "../ui";

/** One function per section id in config.ts. Return null to show nothing. */
const SECTIONS: Record<SectionId, () => ReactNode> = { notice: Notice, fridge: Fridge, order: ActiveOrder, cakes: Cakes, categories: Categories, favourites: Favourites, how: How, partner: Partner };

export function Home() {
  const { cfg, site } = useApp();
  const shown = cfg.home.filter((h) => h.on && (site || !HOME.find((x) => x.id === h.id)?.site));
  return (
    <div className="ca-home">
      <TopBar />
      {shown.map((h) => { const S = SECTIONS[h.id]; return <S key={h.id} />; })}
    </div>
  );
}

function TopBar() {
  const { l, lang, setLang, pointId } = useStore();
  const { on, tx, go, sheet, fridgeId, site } = useApp();
  const point = pointById(fridgeId);
  return (
    <div className="ca-top">
      <div className="ca-wrap">
        {site && (
          <div className="ca-brandrow">
            <b>CakeOut</b>
            <select value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label="Til / Язык / Language">{LANGS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          </div>
        )}
        <div className="ca-toprow">
          <button className="ca-fridgebtn" onClick={() => sheet("fridge")}>
            <Ico n="pin" w={1.9} />
            <span><b>{point ? l(point.name) : tx("loading")}</b><small>{pointId ? point?.hours : tx("pickFridge")}</small></span>
            <Ico n="down" size={18} w={2.4} />
          </button>
          {on("search") && <button className="ca-topicon" aria-label={tx("search")} onClick={() => go({ s: "catalog" })}><Ico n="search" /></button>}
        </div>
      </div>
    </div>
  );
}

function Notice() {
  const { l } = useStore();
  const { cfg } = useApp();
  if (!cfg.notice.on || !cfg.notice.text.uz) return null;
  const { uz, ru, en } = cfg.notice.text;
  return <div className="ca-notice" role="status"><div className="ca-wrap">{l({ uz, ru: ru || uz, en: en || uz })}</div></div>;
}

const PLACES = ["a", "b", "c", "d", "e", "f"];
/** What stands on the shelves. Nothing ready in this fridge: cakes to order instead, so customers never open an empty one. */
function useShelves() {
  const { info } = useProducts();
  const ready = products.filter((p) => info(p).ready).sort((a, b) => Number(b.rating ?? 0) - Number(a.rating ?? 0));
  return ready.length ? { list: ready, toOrder: false } : { list: products.filter((p) => info(p).bake), toOrder: true };
}

function Fridge() {
  const { catalogStatus, retryCatalog } = useStore();
  const { tx, go, sheet } = useApp();
  const shelves = useShelves();
  const loading = catalogStatus === "loading", failed = catalogStatus === "error";
  const inside = loading || failed ? [] : shelves.list.slice(0, 6), toOrder = !!inside.length && shelves.toOrder;
  return (
    <section className="ca-fridge">
      <div className="ca-wrap">
        <div className="ca-headrow"><h1 className="ca-h1">{tx(toOrder ? "toOrder" : "inFridge")}</h1><button onClick={() => go({ s: "catalog", cat: toOrder ? undefined : "ready" })}>{tx("all")}</button></div>
        {toOrder && <p className="ca-fnote">{tx("fridgeEmpty")} {tx("toOrderSub")}.</p>}
        <div className="ca-case">
          <div className={`ca-glass ${inside.length && inside.length <= 3 ? "one" : ""}`}>
            {failed ? <div className="ca-fempty"><p>{tx("offline")}</p><button className="ca-btn" onClick={retryCatalog}>{tx("retry")}</button></div>
              : !loading && !inside.length ? <div className="ca-fempty"><p>{tx("fridgeEmpty")}</p><button className="ca-btn" onClick={() => sheet("fridge")}>{tx("otherFridge")}</button></div>
              : PLACES.map((k, i) => <ShelfPlace key={inside[i]?.id ?? k} p={inside[i]} />)}
          </div>
        </div>
      </div>
    </section>
  );
}

function ShelfPlace({ p }: { p?: Product }) {
  const { cart, add } = useStore();
  const { tx, go } = useApp();
  const { info, left } = useProducts();
  if (!p) return <div className="ca-place"><span className="ca-stand" /><span className="ca-ledge" /><span className="ca-tag" /></div>;
  const i = info(p), key = cartKey(p.id, i.v), have = cart[key] ?? 0;
  const open = () => go({ s: "product", id: p.id, v: i.v });
  return (
    <div className="ca-place">
      <button className="ca-item" onClick={open}>
        <span className="ca-stand"><Pic p={p} size={260} shelf /></span>
        <span className="ca-ledge" />
        <span className="ca-tag"><span>{i.name}</span><b>{i.price.replace(/\s*(so['‘’ʻ]m|сўм|сум|UZS)\s*/i, "")}</b></span>
      </button>
      {/* By-weight sweets need an amount first, so they open instead. */}
      <button className={`ca-plus ${have ? "on" : ""}`} aria-label={`${tx("add")}: ${i.name}`} disabled={have >= left(p, i.v)} onClick={() => (i.v === "kg" ? open() : add(key))}><span>{have && i.v !== "kg" ? have : "+"}</span></button>
    </div>
  );
}

function ActiveOrder() {
  const { l } = useStore();
  const { orders, tx, go } = useApp();
  const o = orders?.find((x) => LIVE.includes(x.status));
  if (!o) return null;
  const point = pointById(o.point_id);
  return (
    <div className="ca-wrap">
      <button className={`ca-active ${o.qr ? "ready" : ""}`} onClick={() => go(o.qr ? { s: "pickup", id: o.id } : { s: "orders" })}>
        <Ico n={o.qr ? "qr" : "orders"} size={28} w={1.9} />
        <span><b>{tx(o.status === "awaiting_payment" ? "hWait" : o.status === "ready" ? "hReady" : o.status === "preparing" ? "hBake" : "hPaid")}</b><small>№ {o.id}{point ? ` · ${l(point.name)}` : ""}</small></span>
        <Ico n="right" size={18} w={2.4} />
      </button>
    </div>
  );
}

const Strip = ({ title, sub, list, open, line }: { title: string; sub?: string; list: Product[]; open: (p: Product) => void; line: (p: Product) => [string, string, string] }) => !list.length ? null : (
  <section className="ca-sec">
    <div className="ca-wrap"><h2 className="ca-h2">{title}</h2>{sub && <p className="ca-sub">{sub}</p>}</div>
    <div className="ca-strip">{list.map((p) => { const [name, mid, price] = line(p); return (
      <button key={p.id} className="ca-cake" onClick={() => open(p)}><Pic p={p} size={480} /><span><b>{name}</b><small>{mid}</small><b>{price}</b></span></button>
    ); })}</div>
  </section>
);

function Cakes() {
  const { catalogStatus } = useStore();
  const { cfg, tx, go } = useApp();
  const { info, price } = useProducts();
  const shelves = useShelves();
  if (catalogStatus === "loading" || catalogStatus === "error") return null;
  if (shelves.toOrder && cfg.home.some((h) => h.id === "fridge" && h.on)) return null; // already on the shelves
  return <Strip title={tx("toOrder")} sub={tx("toOrderSub")} list={products.filter((p) => info(p).bake).slice(0, 10)} open={(p) => go({ s: "product", id: p.id, v: "whole" })} line={(p) => [info(p).name, info(p).baker, price(p, "whole")]} />;
}

function Favourites() {
  const { tx, go, favs, on } = useApp();
  const { info } = useProducts();
  if (!on("favourites")) return null;
  return <Strip title={tx("favs")} list={products.filter((p) => favs.includes(p.id))} open={(p) => go({ s: "product", id: p.id })} line={(p) => [info(p).name, info(p).when, info(p).price]} />;
}

function Categories() {
  const { l, catalogStatus } = useStore();
  const { tx, go } = useApp();
  if (catalogStatus === "loading" || catalogStatus === "error") return null;
  return (
    <section className="ca-sec ca-wrap">
      <h2 className="ca-h2">{tx("sections")}</h2>
      <div className="ca-cats">{categories.map((c) => {
        const first = products.find((p) => p.category === c.id);
        return first && <button key={c.id} onClick={() => go({ s: "catalog", cat: c.id })}><Pic p={first} size={300} /><b>{l(c.name)}</b></button>;
      })}</div>
    </section>
  );
}

function How() {
  const { tx } = useApp();
  return (
    <section className="ca-sec ca-wrap">
      <h2 className="ca-h2">{tx("how")}</h2>
      <ol className="ca-how">{([1, 2, 3] as const).map((n) => <li key={n}><b>{tx(`how${n}`)}</b><span>{tx(`how${n}d`)}</span></li>)}</ol>
    </section>
  );
}

function Partner() {
  const { tx } = useApp();
  return <section className="ca-sec ca-wrap"><div className="ca-partner"><div><h2 className="ca-h2">{tx("baker")}</h2><p>{tx("bakerSub")}</p></div><Link className="ca-btn" href="/providers/">{tx("bakerBtn")}</Link></div></section>;
}
