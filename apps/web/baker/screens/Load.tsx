"use client";

// At the fridge: scan its code, mark what you brought, then one door after another opens for one item each.
import { useCallback, useEffect, useRef, useState } from "react";
import { useAwake, useBarColor } from "@/kit/phone";
import { Scanner, scanInTelegram, scannerHere } from "@/kit/scan";
import { api, ApiError } from "@/lib/api";
import type { L10n } from "@/lib/data";
import type { Variant } from "@/lib/sale";
import { useStore } from "@/lib/store";
import { useBaker } from "../state";
import { BackRow, Ico, Loading, Photo, Retry, Row, Stepper, useWords } from "../ui";
import { doorsFor, isPast, sortJobs, type Job, type Status } from "../work";

type Door = { label: string; state: string; item: number | null; status: string | null; product_id: string; variant: Variant; qty: number; best_before: string | null; order_id: string | null; mine: number | null; name: L10n | null; photo: string | null };
type Waiting = { order_id: string; product_id: string; variant: Variant; units: number; name: L10n; due: string; supplier_status: Status; photo: string | null };
type Sellable = { id: string; variant: Variant; name: L10n; photo: string; weightG: number | null; shelfHours: number; baked: boolean; refill: number; pack: number | null };
type Counted = { product_id: string; variant: Variant; qty: number; best_before: string | null; name: L10n; photo: string | null };
type Fridge = { id: string; name: L10n; sensor: boolean; free: number; forSale: number; doors: Door[]; waiting: Waiting[]; counted: Counted[]; products: Sellable[]; testCode?: string };
type OpenDoor = { id: number; label: string; bestBefore?: string | null };
/** told = customers who got their code, put = items of orders, left = not loaded. */
type Sums = { told: number; put: number; sale: number; out: number; left: number };

export function Load() {
  const { nav, tx, why, codes, replace, loadHome, theme } = useBaker();
  const { showToast } = useStore();
  const id = nav.id ?? "";
  const [f, setF] = useState<Fridge | null>(null);
  const [failed, setFailed] = useState(false);
  const [step, setStep] = useState<"code" | "list" | "doors" | "end">("code");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [open, setOpen] = useState<OpenDoor | null>(null); // a door left open on an earlier visit
  const [sums, setSums] = useState<Sums | null>(null);
  const say = useRef({ why, showToast });
  say.current = { why, showToast };
  useAwake();
  useBarColor(!f || step === "list" ? "#ffffff" : step === "code" ? "#1d1519" : step === "end" ? "#1e5e38" : theme.brand); // as in baker.css

  const check = useCallback(async (code: string) => {
    try { await api(`/provider/fridges/${id}/check`, { body: { code } }); codes[id] = code; setStep("list"); }
    catch (e) { delete codes[id]; setStep("code"); say.current.showToast(say.current.why(e)); }
  }, [id, codes]);
  const load = useCallback(async () => {
    try {
      const r = await api<Fridge>(`/provider/fridges/${id}`), left = r.doors.find((d) => d.mine && (d.status === "loading" || d.status === "removing"));
      setF(r); setFailed(false);
      if (left) {
        setOpen({ id: left.item!, label: left.label });
        setJobs([{ kind: "close", productId: left.product_id, variant: left.variant, name: left.name, photo: left.photo, units: left.qty, orderId: left.order_id ?? undefined, item: left.item!, taking: left.status === "removing" }]);
        setStep("doors");
      } else if (codes[id]) await check(codes[id]); // came from the sticker, or was here a moment ago
      else setStep("code");
    } catch { setFailed(true); }
  }, [id, codes, check]);
  useEffect(() => { load(); }, [load]);

  /** A sticker holds a link to this screen with the fridge and its code; the 6 digits below it work too. True = it was one. */
  const read = (text: string) => {
    let fridge = id, code = text.replace(/\D/g, "");
    try { const q = new URL(text).searchParams; fridge = q.get("fridge") ?? id; code = q.get("code") ?? ""; } catch { /* typed digits, not a link */ }
    if (!/^\d{6}$/.test(code)) return false;
    if (fridge === id) check(code); else { codes[fridge] = code; replace({ s: "load", id: fridge }); }
    return true;
  };
  const finish = (s: Sums) => {
    loadHome();
    if (open) { setOpen(null); setF(null); setStep("code"); load(); } // that was the door from before: now this visit's items
    else { setSums(s); setStep("end"); }
  };

  if (failed) return <div className="ca-screen"><BackRow title={tx("startLoad")} /><Retry again={load} /></div>;
  if (!f) return <Loading />;
  if (step === "list") return <List f={f} reload={load} start={(j) => { setJobs(j); setStep("doors"); }} />;
  if (step === "doors") return <Doors key={open?.id ?? "new"} f={f} jobs={jobs} open={open} code={codes[id] ?? ""} finish={finish} newCode={() => setStep("code")} />;
  if (step === "end" && sums) return <End f={f} sums={sums} />;
  return <Code f={f} read={read} />;
}

function Head({ f, sub }: { f: Fridge; sub?: string }) {
  const { back, tx, nameOf } = useBaker();
  return <header className="ca-pickhead"><button className="ca-round" aria-label={tx("back")} onClick={back}><Ico n="back" /></button><div><b>{nameOf(f.name)}</b>{sub && <small>{sub}</small>}</div></header>;
}

function Code({ f, read }: { f: Fridge; read: (text: string) => boolean }) {
  const { tx } = useBaker();
  const { showToast } = useStore();
  const [how, setHow] = useState<"telegram" | "camera" | null>(null);
  const [looking, setLooking] = useState(false);
  const [typed, setTyped] = useState("");
  useEffect(() => { scannerHere().then(setHow); }, []);
  const scan = () => { if (how === "telegram") scanInTelegram(tx("scanT"), read); else setLooking(true); };
  return (
    <div className="ba-load scan">
      <Head f={f} />
      <div className="frame">{looking ? <Scanner read={(t) => { if (!read(t)) return false; setLooking(false); return true; }} failed={() => { setLooking(false); setHow(null); showToast(tx("noCam")); }} /> : <Ico n="qr" size={132} w={1.2} />}</div>
      <h1>{tx("scanT")}</h1>
      <p>{tx("scanSub")}</p>
      {how && !looking && <button className="ca-btn" onClick={scan}><Ico n="camera" size={20} w={2.2} />{tx("scanBtn")}</button>}
      {f.testCode && <button className={`ca-btn ${how ? "ghost" : ""}`} onClick={() => read(f.testCode!)}>{tx("testScan")}</button>}
      <label>{tx("typeCode")}<input value={typed} inputMode="numeric" autoComplete="off" maxLength={6} placeholder="······" onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setTyped(v); if (v.length === 6) { read(v); setTyped(""); } }} /></label>
    </div>
  );
}

const lineKey = (w: Waiting) => `${w.order_id}|${w.product_id}|${w.variant}`, kindKey = (p: Sellable) => `${p.id}|${p.variant}`;
/** Value of a date-and-time field: the phone's own time. */
const localTime = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
/** The same moment the way the server writes times. */
const utcOf = (local: string) => new Date(local).toISOString().slice(0, 19).replace("T", " ");

function List({ f, start, reload }: { f: Fridge; start: (jobs: Job[]) => void; reload: () => void }) {
  const { tx, due, nameOf, run, busy } = useBaker();
  const { amount, weight, kind, stamp } = useWords();
  const gone = f.doors.filter((d) => d.item && (d.status === "take_out" || (d.status === "for_sale" && isPast(d.best_before))));
  const inside = f.doors.filter((d) => d.status === "for_sale" && !isPast(d.best_before));
  const [out, setOut] = useState(() => gone.map((d) => d.item!));
  const [bring, setBring] = useState(() => f.waiting.filter((w) => w.supplier_status === "ready").map(lineKey));
  // How many of each to sell. To begin with: what has sold since the last visit, as far as there are doors.
  const [sale, setSale] = useState(() => {
    let room = f.forSale + gone.length;
    return Object.fromEntries(f.products.map((p) => { const n = Math.min(p.refill, room); room -= n; return [kindKey(p), { n, g: p.pack ?? 500, until: localTime(new Date(Date.now() + p.shelfHours * 3600_000)), edited: false }]; }));
  });
  const [all, setAll] = useState(false);
  const change = (k: string, v: Partial<(typeof sale)[string]>) => setSale((s) => ({ ...s, [k]: { ...s[k], ...v } }));
  const flip = <V,>(list: V[], v: V) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const selling = Object.values(sale).reduce((a, s) => a + s.n, 0), room = f.forSale + out.length - selling;
  // First what usually goes here; the rest opens with one tap.
  const first = f.products.filter((p) => p.refill), rest = f.products.filter((p) => !p.refill).sort((a, b) => Number(a.baked) - Number(b.baked));
  const shown = [...first, ...(all ? rest : rest.slice(0, Math.max(0, 4 - first.length)))];
  const jobs = sortJobs([
    ...f.doors.filter((d) => d.item && out.includes(d.item)).map((d): Job => ({ kind: "out", item: d.item!, productId: d.product_id, variant: d.variant, name: d.name, photo: d.photo, units: d.qty })),
    ...f.waiting.filter((w) => bring.includes(lineKey(w))).flatMap((w) => Array.from({ length: doorsFor(w) }, (): Job => ({ kind: "order", orderId: w.order_id, productId: w.product_id, variant: w.variant, name: w.name, photo: w.photo, units: w.variant === "whole" ? 1 : w.units }))),
    ...f.products.flatMap((p) => { const s = sale[kindKey(p)]; return Array.from({ length: s.n }, (): Job => ({ kind: "sale", productId: p.id, variant: p.variant, name: p.name, photo: p.photo, units: p.variant === "kg" ? s.g : 1, bestBefore: s.edited ? new Date(s.until).toISOString() : undefined })); }),
  ]);
  return (
    <>
      <div className="ca-screen">
        <BackRow title={tx("broughtT")} />
        {!!gone.length && <section><h2 className="ca-h3">{tx("outT")}</h2>{gone.map((d) => (
          <Pick key={d.item} on={out.includes(d.item!)} flip={() => setOut(flip(out, d.item!))} photo={d.photo} title={nameOf(d.name)} sub={`${d.label} · ${tx(isPast(d.best_before) ? "expired" : "cancelledItem")}`} />
        ))}</section>}

        {!!f.waiting.length && <section><h2 className="ca-h3">{tx("ordersT")}</h2>{f.waiting.map((w) => (
          <Pick key={lineKey(w)} on={bring.includes(lineKey(w))} flip={() => setBring(flip(bring, lineKey(w)))} photo={w.photo} title={`${nameOf(w.name)}${w.variant === "whole" && w.units === 1 ? "" : `, ${amount(w.variant, w.units)}`}`}
            sub={`№ ${w.order_id} · ${w.supplier_status === "ready" ? due(w.due).text : tx("notReadyYet")}`} />
        ))}</section>}

        <section>
          <h2 className="ca-h3">{tx("saleT")}</h2>
          <p className="ca-sub">{f.forSale + out.length ? tx("saleRoom", { n: f.forSale + out.length }) : tx(f.free ? "saleNoRoom" : "e_no_free_door")}</p>
          {shown.map((p) => {
            const k = kindKey(p), s = sale[k], step = p.variant === "kg" ? weight(s.g) : null;
            return (
              <div key={k} className="ba-sell">
                <Row photo={p.photo} title={nameOf(p.name)} sub={p.refill ? tx("refillN", { n: p.refill }) : kind(p.variant, p.weightG)}><Stepper value={s.n} label={s.n} min={0} max={s.n + Math.max(0, room)} less={() => change(k, { n: s.n - 1 })} more={() => change(k, { n: s.n + 1 })} /></Row>
                {s.n > 0 && <div className="more">
                  <label className="date">{tx("until")} <b>{stamp(utcOf(s.until))}</b><input type="datetime-local" value={s.until} min={localTime(new Date())} onClick={(e) => e.currentTarget.showPicker?.()} onChange={(e) => e.target.value && change(k, { until: e.target.value, edited: true })} /></label>
                  {step && <span>{tx("bag")}<Stepper value={s.g} label={step} min={100} max={5000} less={() => change(k, { g: s.g - 100 })} more={() => change(k, { g: s.g + 100 })} /></span>}
                </div>}
              </div>
            );
          })}
          {f.products.length > shown.length && <button className="ca-btn soft" onClick={() => setAll(true)}>{tx("moreCakes", { n: f.products.length - shown.length })}</button>}
        </section>

        {!!inside.length && <section><h2 className="ca-h3">{tx("insideT")}</h2>{inside.map((d) => (
          <Row key={d.item} photo={d.photo} title={nameOf(d.name)} sub={`${d.label} · ${amount(d.variant, d.qty)}`}><button className="ca-small" aria-pressed={out.includes(d.item!)} onClick={() => setOut(flip(out, d.item!))}>{tx(out.includes(d.item!) ? "cancel" : "takeBack")}</button></Row>
        ))}</section>}

        {!!f.counted.length && <section><h2 className="ca-h3">{tx("countedT")}</h2><p className="ca-sub">{tx("countedSub")}</p>{f.counted.map((c) => <Old key={`${c.product_id}|${c.variant}`} c={c} busy={busy} save={async (qty) => { await run(() => api("/provider/stock", { method: "PUT", body: { pointId: f.id, productId: c.product_id, variant: c.variant, qty } }), tx("saved")); reload(); }} />)}</section>}
      </div>
      <div className="ca-bar"><button className="ca-btn" disabled={!jobs.length} onClick={() => start(jobs)}>{jobs.length ? tx("doorsGo", { n: jobs.length }) : tx("chooseSome")}</button></div>
    </>
  );
}

const Pick = ({ on, flip, photo, title, sub }: { on: boolean; flip: () => void; photo: string | null; title: string; sub: string }) => <button className="ba-tap ba-pick" aria-pressed={on} onClick={flip}><Row photo={photo} title={title} sub={sub}><i>{on && <Ico n="check" size={18} w={3} />}</i></Row></button>;

/** Stock that was typed in as a number before doors were used. It can only go down: new items go behind doors. */
function Old({ c, busy, save }: { c: Counted; busy: boolean; save: (qty: number) => void }) {
  const { tx, nameOf } = useBaker();
  const { amount } = useWords();
  const [n, setN] = useState(c.qty);
  const step = c.variant === "kg" ? 100 : 1, old = isPast(c.best_before);
  return <div className="ba-sell"><Row photo={c.photo} title={nameOf(c.name)} sub={old ? tx("expired") : amount(c.variant, c.qty)}>{old ? <button className="ca-small" disabled={busy} onClick={() => save(0)}>{tx("takeBack")}</button> : <Stepper value={n} label={amount(c.variant, n)} min={0} max={c.qty} less={() => setN(Math.max(0, n - step))} more={() => setN(Math.min(c.qty, n + step))} />}</Row>{n !== c.qty && <button className="ca-small" disabled={busy} onClick={() => save(n)}>{tx("save")}</button>}</div>;
}

/** One door at a time: it opens, the item goes in (or comes out), the baker says it is closed, the next one opens. */
function Doors({ f, jobs: start, open: before, code, finish, newCode }: { f: Fridge; jobs: Job[]; open: OpenDoor | null; code: string; finish: (s: Sums) => void; newCode: () => void }) {
  const { tx, why, nameOf } = useBaker();
  const { showToast } = useStore();
  const { weight, stamp } = useWords();
  const [jobs, setJobs] = useState(start);
  const [at, setAt] = useState(0);
  const [door, setDoor] = useState(before);
  const [stuck, setStuck] = useState<"" | "retry" | "code">(""); // the door did not open: try again, or scan again
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Record<string, "full" | "empty">>({}); // doors used on this visit
  const sums = useRef<Sums>({ told: 0, put: 0, sale: 0, out: 0, left: 0 });
  const j = jobs[at], after = jobs.filter((x) => x.kind !== "close").length;

  const openNext = async (i: number): Promise<void> => {
    const n = jobs[i];
    if (!n) return finish(sums.current);
    setAt(i); setDoor(null); setStuck(""); setBusy(true);
    try {
      const taking = n.kind === "out" || n.taking;
      setDoor(await api<OpenDoor>(taking ? `/provider/items/${n.item}/take-out` : `/provider/fridges/${f.id}/open`, {
        body: taking ? { code } : { code, orderId: n.orderId, productId: n.productId, variant: n.variant, bestBefore: n.bestBefore, grams: !n.orderId && n.variant === "kg" ? n.units : undefined },
      }));
    } catch (e) {
      const other = e instanceof ApiError ? (e.data.item as OpenDoor | undefined) : undefined;
      if (other) { // an earlier door was never closed: that one first
        setJobs([...jobs.slice(0, i), { kind: "close", productId: "", variant: "whole", name: null, photo: null, units: 1 }, ...jobs.slice(i)]);
        setDoor(other);
      } else if (e instanceof ApiError && (e.code === "wrong_code" || e.code === "too_many_attempts")) { showToast(why(e)); setStuck("code"); }
      else if (!(e instanceof ApiError) || e.status >= 500) { showToast(why(e)); setStuck("retry"); }
      else { showToast(`${nameOf(n.name)}: ${why(e)}`); sums.current.left++; return openNext(i + 1); } // only this item can't go in
    } finally { setBusy(false); }
  };
  const begun = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: opens the first door once
  useEffect(() => { if (!begun.current && !before) openNext(0); begun.current = true; }, []);

  const closed = async () => {
    if (!door || busy) return;
    setBusy(true);
    try {
      const r = await api<{ loaded?: string; told?: boolean; forSale?: boolean; removed?: boolean }>(`/provider/items/${door.id}/closed`, { method: "POST" }), s = sums.current;
      if (r.removed) s.out++; else if (r.forSale) s.sale++; else if (r.loaded) { s.put++; if (r.told) s.told++; }
      setDone((d) => ({ ...d, [door.label]: r.removed ? "empty" : "full" }));
    } catch (e) { showToast(why(e)); setBusy(false); return; }
    await openNext(at + 1);
  };
  const skip = async () => {
    if (door) { await api(`/provider/items/${door.id}/cancel`, { method: "POST" }).catch(() => {}); showToast(tx("shutDoor", { c: door.label })); }
    sums.current.left++;
    await openNext(at + 1);
  };
  // A fridge with door sensors reports the closed door itself.
  const closing = useRef(closed);
  closing.current = closed;
  const watched = f.sensor ? door?.id : undefined;
  useEffect(() => {
    if (!watched) return;
    const t = setInterval(async () => {
      const r = await api<Fridge>(`/provider/fridges/${f.id}`).catch(() => null), d = r?.doors.find((x) => x.item === watched);
      if (r && d?.status !== "loading" && d?.status !== "removing") closing.current();
    }, 3000);
    return () => clearInterval(t);
  }, [watched, f.id]);

  const out = j?.kind === "out", units = j && (j.variant === "kg" ? `, ${weight(j.units)}` : j.units > 1 ? ` × ${j.units}` : "");
  const color = (d: Door) => (d.label === door?.label ? "now" : done[d.label] === "full" ? "new" : done[d.label] === "empty" || d.state === "free" ? "free" : "");
  return (
    <div className="ba-load">
      <Head f={f} sub={j?.kind === "close" ? undefined : tx("stepN", { a: jobs.slice(0, at + 1).filter((x) => x.kind !== "close").length, b: after })} />
      <div className="mid">
        <div className={`door ${door ? "" : "wait"}`}>{door?.label ?? "···"}</div>
        <h1 aria-live="polite">{door ? tx(j?.kind === "close" ? "justClose" : out ? "takeOut" : "putIn") : stuck ? tx("offline") : tx("opening")}</h1>
        {j?.name && <div className="item"><Photo id={j.photo} size={280} tall /><div><b>{nameOf(j.name)}{units}</b><small className={j.kind === "sale" ? "later" : "now"}>{j.orderId ? tx("order", { id: j.orderId }) : j.kind === "sale" ? (door?.bestBefore ? tx("saleUntil", { t: stamp(door.bestBefore) }) : tx("saleT")) : out ? tx("outT") : ""}</small></div></div>}
        <div className="doors" aria-hidden="true">{f.doors.map((d) => <span key={d.label} className={color(d)}>{d.label}</span>)}</div>
      </div>
      {stuck ? <button className="ca-btn white" onClick={() => (stuck === "code" ? newCode() : openNext(at))}>{tx(stuck === "code" ? "scanBtn" : "retry")}</button>
        : <button className="ca-btn white" disabled={!door || busy} onClick={closed}><Ico n="check" size={20} w={2.8} />{tx(j?.kind === "close" ? "closeDone" : out ? "outDone" : "putDone")}</button>}
      <div className="side"><button disabled={!door || busy || !code || !j?.name} onClick={() => openNext(at)}>{tx("again")}</button><button disabled={busy} onClick={skip}>{tx("skip")}</button></div>
    </div>
  );
}

function End({ f, sums: s }: { f: Fridge; sums: Sums }) {
  const { tx, replace, nameOf } = useBaker();
  const lines = [s.told && tx("endOrders", { n: s.told }), s.put > s.told && tx("endPut", { n: s.put }), s.sale && tx("endSale", { n: s.sale }), s.out && tx("endOut", { n: s.out }), s.left && tx("endLeft", { n: s.left })].filter(Boolean) as string[];
  return (
    <div className="ba-load end">
      <div className="mid"><span className="tick"><Ico n="check" size={56} w={2.6} /></span><h1>{s.told + s.put + s.sale + s.out ? tx("endT") : nameOf(f.name)}</h1>{lines.length ? lines.map((t) => <p key={t}>{t}</p>) : <p>{tx("endNothing")}</p>}</div>
      <button className="ca-btn white" onClick={() => replace({ s: "today" })}>{tx("toHome")}</button>
    </div>
  );
}
