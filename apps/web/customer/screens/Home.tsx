"use client";

// The home page: a list of sections. Their order and on/off come from the design config.
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { LANGS, photoUrl, pointById, products, type Lang, type Product } from "@/lib/data";
import { useStore } from "@/lib/store";
import { HOME, inType, TYPES, type SectionId } from "../config";
import { canCollect, LIVE, useApp, useProducts } from "../state";
import { AddButton, Card, Heart, Ico, Pic } from "../ui";

/** One function per section id in config.ts. Return null to show nothing. */
const SECTIONS: Record<SectionId, () => ReactNode> = { notice: Notice, categories: Types, fridge: Fridge, order: ActiveOrder, cakes: Cakes, more: More, favourites: Favourites, how: How, partner: Partner };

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
  const { l, lang, setLang, user } = useStore();
  const { on, tx, go, sheet, fridgeId, site } = useApp();
  const point = pointById(fridgeId);
  return (
    <header className="ca-top">
      <div className="ca-wrap">
        <div className="ca-toprow">
          <button className="ca-place" onClick={() => sheet("fridge")}>
            <span className="dot"><Ico n="pin" size={20} /></span>
            <span><small>{tx("where")}</small><b>{point ? l(point.name) : tx("loading")}</b></span>
            <Ico n="down" size={18} w={2.4} />
          </button>
          {site && <select value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label="Til / Язык / Language">{LANGS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>}
          <button className="ca-avatar" aria-label={tx("profile")} onClick={() => go({ s: "profile" })}>{user?.photo_url ? <img src={user.photo_url} alt="" /> : user ? user.first_name[0] : <Ico n="profile" size={22} />}</button>
        </div>
        {on("search") && <button className="ca-find" onClick={() => go({ s: "catalog", v: "search" })}><Ico n="search" size={21} /><span>{tx("searchHint")}</span></button>}
      </div>
    </header>
  );
}

function Notice() {
  const { l } = useStore();
  const { cfg } = useApp();
  if (!cfg.notice.on || !cfg.notice.text.uz) return null;
  const { uz, ru, en } = cfg.notice.text;
  return <div className="ca-wrap"><div className="ca-notice" role="status">{l({ uz, ru: ru || uz, en: en || uz })}</div></div>;
}

/** Kinds of cake, as round photos. Only kinds that exist in the catalog are shown. */
function Types() {
  const { l, catalogStatus } = useStore();
  const { tx, go } = useApp();
  if (catalogStatus === "error") return null;
  return (
    <section className="ca-types" aria-label={tx("sections")}>{TYPES.filter((t) => catalogStatus === "loading" || products.some((p) => inType(p, t.id))).map((t) => (
      <button key={t.id} onClick={() => go({ s: "catalog", cat: t.id })}><img src={photoUrl(t.photo, 160, 160)} alt="" width={68} height={68} /><span>{l(t.label)}</span></button>
    ))}</section>
  );
}

/** What is in the chosen fridge, most popular first. Nothing ready there: cakes to order instead, so nobody opens an empty one. */
function useShelves() {
  const { info } = useProducts();
  const ready = products.filter((p) => info(p).ready);
  // Cakes first, one sweet after every third, so the first cards show variety.
  const cakes = ready.filter((p) => p.category === "cakes"), rest = ready.filter((p) => p.category !== "cakes"), list: Product[] = [];
  while (cakes.length || rest.length) list.push(...cakes.splice(0, 3), ...rest.splice(0, cakes.length ? 1 : rest.length));
  return ready.length ? { list: list.sort((a, b) => Number(b.rating ?? 0) - Number(a.rating ?? 0)), toOrder: false } : { list: products.filter((p) => info(p).bake), toOrder: true };
}
const FEATURED = 6;

function Fridge() {
  const { catalogStatus, retryCatalog } = useStore();
  const { tx, go, sheet } = useApp();
  const { list, toOrder } = useShelves();
  if (catalogStatus === "error") return <section className="ca-sec ca-wrap"><div className="ca-empty"><p>{tx("offline")}</p><button className="ca-btn" onClick={retryCatalog}>{tx("retry")}</button></div></section>;
  const loading = catalogStatus === "loading";
  return (
    <section className="ca-sec first">
      <div className="ca-wrap ca-headrow"><div><h1 className="ca-h1">{tx(toOrder && !loading ? "toOrder" : "inFridge")}</h1>{toOrder && !loading && <p className="ca-sub">{tx("toOrderSub")}</p>}</div>
        <button onClick={() => go({ s: "catalog", cat: toOrder ? undefined : "ready" })}>{tx("all")}</button></div>
      {!loading && !list.length ? <div className="ca-empty"><p>{tx("fridgeEmpty")}</p><button className="ca-btn" onClick={() => sheet("fridge")}>{tx("otherFridge")}</button></div>
        : <div key={list[0]?.id} className="ca-strip">{loading ? [1, 2, 3].map((n) => <div key={n} className="ca-feat wait" />) : list.slice(0, FEATURED).map((p, n) => <Feature key={p.id} p={p} first={n < 2} />)}</div>}
    </section>
  );
}

function Feature({ p, first }: { p: Product; first: boolean }) {
  const { tx, go } = useApp();
  const { info } = useProducts();
  const i = info(p);
  return (
    <div className="ca-feat">
      <button className="open" onClick={() => go({ s: "product", id: p.id, v: i.v })}><Pic p={p} size={700} tall first={first} /><span className="txt"><small>{i.ready && i.v === "portion" ? tx(i.v) : i.when}</small><b>{i.name}</b><em>{i.price}</em></span></button>
      <Heart id={p.id} name={i.name} /><AddButton p={p} />
    </div>
  );
}

function ActiveOrder() {
  const { l } = useStore();
  const { orders, tx, go } = useApp();
  const o = orders?.find(canCollect) ?? orders?.find((x) => LIVE.includes(x.status));
  if (!o) return null;
  const point = pointById(o.point_id), ready = canCollect(o);
  return (
    <div className="ca-wrap">
      <button className={`ca-active ${ready ? "ready" : ""}`} onClick={() => go(ready ? { s: "pickup", id: o.id } : { s: "orders" })}>
        <Ico n={ready ? "qr" : "orders"} size={28} w={1.9} />
        <span><b>{tx(o.status === "awaiting_payment" ? "hWait" : o.status === "ready" ? "hReady" : ready ? "hPart" : o.status === "preparing" ? "hBake" : "hPaid")}</b><small>№ {o.id}{point ? ` · ${l(point.name)}` : ""}</small></span>
        <Ico n="right" size={18} w={2.4} />
      </button>
    </div>
  );
}

const Strip = ({ title, sub, list, open, line }: { title: string; sub?: string; list: Product[]; open: (p: Product) => void; line: (p: Product) => [string, string, string] }) => !list.length ? null : (
  <section className="ca-sec">
    <div className="ca-wrap"><h2 className="ca-h2">{title}</h2>{sub && <p className="ca-sub">{sub}</p>}</div>
    <div className="ca-strip">{list.map((p) => { const [name, mid, price] = line(p); return (
      <button key={p.id} className="ca-cake" onClick={() => open(p)}><Pic p={p} size={480} last /><span><b>{name}</b><small>{mid}</small><b>{price}</b></span></button>
    ); })}</div>
  </section>
);

function Cakes() {
  const { catalogStatus } = useStore();
  const { cfg, tx, go } = useApp();
  const { info, price } = useProducts();
  const shelves = useShelves();
  if (catalogStatus === "loading" || catalogStatus === "error") return null;
  if (shelves.toOrder && cfg.home.some((h) => h.id === "fridge" && h.on)) return null; // already shown above
  const top = shelves.list.slice(0, FEATURED); // the first photos there are already on the page
  return <Strip title={tx("toOrder")} sub={tx("toOrderSub")} list={products.filter((p) => info(p).bake).sort((a, b) => Number(top.includes(a)) - Number(top.includes(b))).slice(0, 14)} open={(p) => go({ s: "product", id: p.id, v: "whole" })} line={(p) => [info(p).name, info(p).baker, price(p, "whole")]} />;
}

/** Everything else in this fridge, two in a row. */
function More() {
  const { catalogStatus } = useStore();
  const { cfg, tx } = useApp();
  const { list, toOrder } = useShelves();
  const rest = cfg.home.some((h) => h.id === "fridge" && h.on) ? list.slice(FEATURED) : list;
  const [n, setN] = useState(12);
  if (catalogStatus === "loading" || catalogStatus === "error" || toOrder || !rest.length) return null;
  return (
    <section className="ca-sec ca-wrap">
      <h2 className="ca-h2">{tx("moreHere")}</h2>
      <div className="ca-grid">{rest.slice(0, n).map((p) => <Card key={p.id} p={p} />)}</div>
      {rest.length > n && <button className="ca-btn soft" onClick={() => setN(n + 12)}>{tx("showMore")}</button>}
    </section>
  );
}

function Favourites() {
  const { tx, go, favs, on } = useApp();
  const { info } = useProducts();
  if (!on("favourites")) return null;
  return <Strip title={tx("favs")} list={products.filter((p) => favs.includes(p.id))} open={(p) => go({ s: "product", id: p.id })} line={(p) => [info(p).name, info(p).when, info(p).price]} />;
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
