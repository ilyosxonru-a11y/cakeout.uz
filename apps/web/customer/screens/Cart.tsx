"use client";

// Cart and checkout on one screen.
import { useEffect, useMemo, useState } from "react";
import { api, apiEnabled, ApiError } from "@/lib/api";
import { bakeDays, dayIn, formatPrice, pointById, productById, supplierById } from "@/lib/data";
import { fmtDay } from "@/lib/dates";
import { fmtWeight, needsStock, orderItem, parseKey, unitOf } from "@/lib/sale";
import { useStore } from "@/lib/store";
import { openLink } from "@/kit/phone";
import { kindOf, useApp, useProducts } from "../state";
import { Ico, Pic, Stepper, Title } from "../ui";

const METHODS = [["click", "Click"], ["payme", "Payme"], ["uzum", "Uzum"]] as const;
/** The days on which these cakes can be baked, and the bakers among them who take no orders now (GET /pickup-days). */
type Plan = { days: { day: string; free: boolean }[]; closed: string[] };

export function Cart() {
  const { l, lang, cart, setQty, clear, pointId, user, showToast, refreshStock, catalogStatus, t } = useStore();
  const { on, tx, go, sheet, fridgeId, loadOrders } = useApp();
  const { info, left, soldHere, step } = useProducts();
  const [usable, setUsable] = useState<Record<string, boolean> | null>(null);
  const [pick, setPick] = useState<string>("click");
  const [day, setDay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [asked, ask] = useState(0);
  // One key per basket: a double tap or a retry after a network error can't create a second order.
  const contents = JSON.stringify([cart, fridgeId, pick, day]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new key whenever the basket changes
  const idemKey = useMemo(() => crypto.randomUUID(), [contents]);

  useEffect(() => {
    if (!apiEnabled) return;
    api<{ method: string; available: boolean }[]>("/payments/methods").then((m) => {
      setUsable(Object.fromEntries(m.map((x) => [x.method, x.available])));
      setPick((cur) => (m.some((x) => x.method === cur && x.available) ? cur : m.find((x) => x.available)?.method ?? cur));
    }).catch(() => setUsable(null));
  }, []);

  const lines = Object.entries(cart).flatMap(([key, n]) => {
    const { id, variant } = parseKey(key), p = productById(id), u = p && unitOf(p, variant);
    if (!p || !u) return [];
    const by = step(p, variant), closed = !needsStock(p, variant) && (!!plan?.closed.includes(p.supplier) || !!supplierById(p.supplier)?.closed);
    // Sweets packed by the baker are sold by the bag, so an odd weight is rounded up to whole bags.
    return [{ key, qty: Math.ceil(n / by) * by, by, variant, p, u, closed, max: soldHere(p) && !closed ? Math.floor(Math.min(99, left(p, variant)) / by) * by : 0 }];
  });
  const baked = lines.filter((x) => !needsStock(x.p, x.variant)), cakes = baked.map((x) => `${encodeURIComponent(x.p.id)}:${x.qty}`).join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `asked` asks again after a day filled up
  useEffect(() => {
    if (!apiEnabled || !cakes) return setPlan(null);
    let on = true;
    api<Plan>(`/pickup-days?items=${cakes}`).then((r) => { if (on) setPlan(r); }).catch(() => {}); // the days below are worked out here instead
    return () => { on = false; };
  }, [cakes, asked]);
  if (!lines.length) return (
    <div className="ca-screen"><Title>{tx("cart")}</Title>
      <div className="ca-empty"><span className="ca-bigico"><Ico n="cart" size={44} w={1.6} /></span><p>{tx(catalogStatus === "loading" ? "loading" : "cartEmpty")}</p><button className="ca-btn" onClick={() => go({ s: "home" })}>{tx("openFridge")}</button></div>
    </div>
  );

  const days = plan?.days.length ? plan.days : Array.from({ length: 10 }, (_, i) => ({ day: dayIn(bakeDays(baked.map((x) => supplierById(x.p.supplier))) + i), free: true }));
  const free = days.filter((d) => d.free).map((d) => d.day), date = day && free.includes(day) ? day : free[0];
  const total = lines.reduce((a, x) => a + x.u.price * x.qty, 0), missing = lines.some((x) => x.qty > x.max);
  const point = pointById(fridgeId), noPay = !!usable && !Object.values(usable).some(Boolean);

  const order = async () => {
    setBusy(true);
    try {
      const r = await api<{ id: string; demo: boolean; payUrl: string }>("/orders", {
        headers: { "idempotency-key": idemKey },
        body: { pointId: fridgeId, payMethod: pick, ...(baked.length && on("pickupDay") ? { pickupDate: date } : {}), items: lines.map(orderItem) },
      });
      await loadOrders();
      clear(); refreshStock();
      go({ s: "orders" });
      if (r.demo) go({ s: "orders", id: r.id, sheet: "pay" }); else openLink(r.payUrl);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "", said = code.split(":")[0];
      if (said === "out_of_stock") refreshStock();
      if (["day_full", "no_free_day", "bakery_closed"].includes(said)) ask((n) => n + 1);
      if (e instanceof ApiError && e.status === 401) sheet("signin");
      showToast(tx(said === "out_of_stock" ? "stockGone" : said === "day_full" || said === "no_free_day" ? "dayFull" : said === "bakery_closed" ? "bakerClosed" : code ? "error" : "offline"));
    } finally { setBusy(false); }
  };
  const pay = () => (!apiEnabled ? showToast(t("demo_note")) : !pointId ? sheet("fridge") : !user ? sheet("signin") : order());

  return (
    <>
      <div className="ca-screen">
        <Title>{tx("cart")}</Title>
        {lines.map((x) => (
          <div key={x.key} className="ca-line">
            <button className="thumb" aria-label={info(x.p).name} onClick={() => go({ s: "product", id: x.p.id, v: x.variant })}><Pic p={x.p} size={160} /></button>
            <div><b>{info(x.p).name}</b><small>{tx(kindOf(x.variant))}{x.variant === "kg" ? "" : ` · ${fmtWeight(x.u.weightG, lang)}`}{x.variant === "now" ? ` · ${tx("ready").replaceAll(" ", "\u00a0")}` : ""}</small>{x.qty > x.max ? <span className="ca-bad">{x.closed ? tx("bakerClosed") : x.max ? tx("onlyLeft", { n: x.variant === "kg" ? fmtWeight(x.max * 100, lang) : x.max }) : tx("gone")}</span> : <b>{formatPrice(x.u.price * x.qty, lang)}</b>}</div>
            {x.max ? <Stepper value={x.qty} max={x.max} label={x.variant === "kg" ? fmtWeight(x.qty * 100, lang) : String(x.qty)} less={() => setQty(x.key, Math.min(x.qty - x.by, x.max))} more={() => setQty(x.key, x.qty + x.by)} />
              : <button className="ca-small" onClick={() => setQty(x.key, 0)}>{tx("remove")}</button>}
          </div>
        ))}
        <h2 className="ca-h3">{tx("where")}</h2>
        <button className="ca-field" onClick={() => sheet("fridge")}><span><b>{point && l(point.name)}</b><small>{point && `${l(point.address)} · ${point.hours}`}</small></span><em>{tx(pointId ? "change" : "choose")}</em></button>
        <h2 className="ca-h3">{tx("when")}</h2>
        {baked.length ? <>
          {on("pickupDay") && <div className="ca-days">{days.map(({ day: d, free: ok }) => <button key={d} disabled={!ok} aria-pressed={d === date} onClick={() => setDay(d)}><small>{fmtDay(d, lang, ["weekday"])}</small><b>{fmtDay(d, lang, ["day"])}</b><small>{fmtDay(d, lang, ["month"])}</small></button>)}</div>}
          <p className="ca-later">{tx(date ? "bakeText" : "noDay")}</p></> : <div className="ca-good">{tx("nowText")}</div>}
        <h2 className="ca-h3">{tx("pay")}</h2>
        <div className="ca-pays">{METHODS.filter(([id]) => usable?.[id] !== false).map(([id, name]) => <button key={id} aria-pressed={id === pick} onClick={() => setPick(id)}>{name}</button>)}</div>
        {noPay && <p className="ca-later">{tx("payOff")}</p>}
      </div>
      <div className="ca-bar col">
        <div className="ca-total"><span>{tx("total")}</span><b>{formatPrice(total, lang)}</b></div>
        <button className={`ca-btn ${user || !apiEnabled || !pointId || missing ? "" : "tg"}`} disabled={busy || missing || noPay || (baked.length > 0 && !date)} onClick={pay}>{missing ? tx("fixCart") : !pointId ? tx("chooseFridge") : !user && apiEnabled ? tx("signIn") : `${tx("payBtn")} · ${formatPrice(total, lang)}`}</button>
      </div>
    </>
  );
}
