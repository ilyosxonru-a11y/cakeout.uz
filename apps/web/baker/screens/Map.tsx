"use client";

// Where to go: one pin per fridge with the number of items it waits for, and what they are.
import { useEffect, useState } from "react";
import { useFridgeMap } from "@/kit/map";
import { openLink, routeUrl } from "@/kit/phone";
import { api } from "@/lib/api";
import { regions } from "@/lib/data";
import { fmtDay } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { useBaker } from "../state";
import { Ico, Photo, Sheet, Stepper } from "../ui";
import { trips } from "../work";

export function MapScreen() {
  const { l } = useStore();
  const { home, tx, nav, go, sheet, nameOf } = useBaker();
  const all = trips(home!), busiest = [...all].sort((a, b) => b.n - a.n)[0];
  const [picked, setPicked] = useState(nav.id);
  const t = all.find((x) => x.fridge.id === picked) ?? busiest;
  const box = useFridgeMap(all.map((x) => ({
    id: x.fridge.id, region: x.fridge.region, lat: x.fridge.lat, lng: x.fridge.lng, name: nameOf(x.fridge.name),
    pin: x.orders + x.sale ? String(x.n) : x.out ? "!" : "✓", tone: x.n ? "" : "ok",
  })), t?.fridge.id ?? "", setPicked);
  const cities = regions.filter((r) => all.some((x) => x.fridge.region === r.id));
  const f = t?.fridge;
  return (
    <div className="ca-map ba-map">
      <div ref={box} className="tiles" />
      <div className="ba-maptop">
        {cities.length > 1 && <div className="ca-chips regions">{cities.map((r) => <button key={r.id} aria-pressed={r.id === f?.region} onClick={() => setPicked([...all].filter((x) => x.fridge.region === r.id).sort((a, b) => b.n - a.n)[0].fridge.id)}>{l(r.name)}</button>)}</div>}
        <div className="ba-mapnote"><h1>{tx("whereT")}</h1><small>{tx("whereSub")}</small></div>
      </div>
      {t && f && (
        <div className="ca-spots"><article className="ca-spot" key={f.id}>
          <h2>{nameOf(f.name)}</h2>
          <p>{f.hours} · {tx("free", { n: f.free })}</p>
          <div className="row">
            {!!t.photos.length && <span className="pics">{t.photos.slice(0, 4).map((p) => <Photo key={p} id={p} size={120} />)}</span>}
            <b className={t.n ? "what" : "what now"}>{t.n ? [t.orders && tx("nOrders", { n: t.orders }), t.sale && tx("nSale", { n: t.sale }), t.out && tx("nOut", { n: t.out })].filter(Boolean).join("\n") : tx("allThere")}</b>
          </div>
          <div className="acts"><button className="ca-btn soft" onClick={() => openLink(routeUrl(f))}><Ico n="route" size={20} w={2.2} />{tx("way")}</button><button className={`ca-btn ${t.n ? "" : "black"}`} onClick={() => go({ s: "load", id: f.id })}>{tx(t.n ? "startLoad" : "putSale")}</button></div>
          <button className="ca-textbtn" onClick={() => sheet("book", f.id)}>{tx("bookIt")}</button>
        </article></div>
      )}
    </div>
  );
}

type Avail = { days: string[]; points: { pointId: string; cells: number; days: { day: string; free: number; mine: number }[] }[] };
type Booking = { id: number; point_id: string; day: string; cells: number; note: string; status: string };
/** Book doors at a fridge for a day in the next two weeks. */
export function BookSheet() {
  const { lang } = useStore();
  const { nav, home, tx, run, busy, placeOf, why } = useBaker();
  const [av, setAv] = useState<Avail | null>(null);
  const [mine, setMine] = useState<Booking[]>([]);
  const [failed, setFailed] = useState("");
  const [day, setDay] = useState("");
  const [n, setN] = useState(1);
  const load = () => Promise.all([api<Avail>("/provider/availability?days=14"), api<Booking[]>("/provider/bookings")]).then(([a, b]) => { setAv(a); setMine(b); setFailed(""); }).catch((e) => setFailed(why(e)));
  // biome-ignore lint/correctness/useExhaustiveDependencies: load once when the panel opens
  useEffect(() => { load(); }, []);
  const days = av?.points.find((p) => p.pointId === nav.id)?.days ?? [], slot = days.find((d) => d.day === day);
  const book = async () => { await run(async () => { await api("/provider/bookings", { body: { pointId: nav.id, day, cells: n, note: "" } }); setDay(""); setN(1); }, tx("booked")); await load(); };
  const cancel = async (id: number) => { await run(() => api(`/provider/bookings/${id}`, { method: "DELETE" }), tx("unbooked")); await load(); };
  const booked = mine.filter((b) => b.status === "booked" && b.day >= (home?.today ?? ""));
  return (
    <Sheet title={tx("bookT")}>
      <p className="ca-sub">{nav.id && placeOf(nav.id)}. {tx("bookSub")}</p>
      {failed && <><p className="ca-bad">{failed}</p><button className="ca-btn soft" onClick={load}>{tx("retry")}</button></>}
      {!av && !failed && <div className="ba-bone wait" />}
      <div className="ca-days">{days.map((d) => <button key={d.day} disabled={d.free < 1} aria-pressed={d.day === day} onClick={() => { setDay(d.day); setN((x) => Math.min(x, d.free)); }}><small>{fmtDay(d.day, lang, ["weekday"])}</small><b>{fmtDay(d.day, lang, ["day"])}</b><small>{d.mine ? tx("mineN", { n: d.mine }) : d.free < 1 ? tx("full") : tx("freeN", { n: d.free })}</small></button>)}</div>
      {slot && <><div className="ca-headrow ba-line"><b>{tx("doorsQ")}</b><Stepper value={n} label={n} min={1} max={Math.min(slot.free, 50)} less={() => setN(n - 1)} more={() => setN(n + 1)} /></div>
        <button className="ca-btn" disabled={busy} onClick={book}>{tx("bookBtn")} · {fmtDay(day, lang, ["day", "month"])}</button></>}
      {!!booked.length && <><h3 className="ca-h3">{tx("myBookings")}</h3>{booked.map((b) => <div key={b.id} className="ca-headrow ba-line"><span><b>{fmtDay(b.day, lang)}</b><small>{placeOf(b.point_id)} · {tx("pcs", { n: b.cells })}</small></span>{b.day > (home?.today ?? "") && <button className="ca-small" disabled={busy} onClick={() => cancel(b.id)}>{tx("cancel")}</button>}</div>)}</>}
    </Sheet>
  );
}
