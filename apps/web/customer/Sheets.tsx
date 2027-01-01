"use client";

// Panels that slide up: choose a fridge, sign in, test payment. The phone's back button closes them.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api, setToken, type ApiUser } from "@/lib/api";
import { formatPrice, pointById, points, products, regions } from "@/lib/data";
import { needsStock, unitsLeft, VARIANTS, unitOf } from "@/lib/sale";
import { fromApiUser, useStore } from "@/lib/store";
import { openLink, useApp } from "./state";
import { Ico } from "./ui";

export function Sheets() {
  const { nav } = useApp();
  return nav.sheet === "fridge" ? <FridgeSheet /> : nav.sheet === "signin" ? <SignInSheet /> : nav.sheet === "pay" ? <PaySheet /> : null;
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  const { back, tx } = useApp();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") back(); };
    document.addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", key); document.body.style.overflow = ""; before?.focus?.({ preventScroll: true }); };
  }, [back]);
  return <div className="ca-sheet"><button className="veil" aria-label={tx("close")} onClick={back} /><div ref={box} className="box" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}><h2 className="ca-h2">{title}</h2>{children}</div></div>;
}

function FridgeSheet() {
  const { l, pointId, setPointId, stock } = useStore();
  const { tx, go, back, fridgeId } = useApp();
  const here = pointById(fridgeId)?.region;
  const count = (id: string) => products.filter((p) => VARIANTS.some((v) => unitOf(p, v) && needsStock(p, v) && unitsLeft(stock, id, p, v) > 0)).length;
  return (
    <Panel title={tx("chooseFridge")}>
      <button className="ca-btn soft" onClick={() => go({ s: "map" })}><Ico n="pin" size={20} /> {tx("onMap")}</button>
      {[...regions].sort((a, b) => Number(b.id === here) - Number(a.id === here)).map((r) => {
        const list = points.filter((p) => p.region === r.id);
        return !!list.length && <div key={r.id}><h3 className="ca-region">{l(r.name)}</h3>{list.map((f) => (
          <button key={f.id} className="ca-field" aria-pressed={f.id === pointId} onClick={() => { setPointId(f.id); back(); }}><span><b>{l(f.name)}</b><small>{l(f.address)} · {f.hours}</small></span><em className="now">{tx("count", { n: count(f.id) })}</em></button>
        ))}</div>;
      })}
    </Panel>
  );
}

type Start = { poll: string; number: number; url: string };
function SignInSheet() {
  const { user, setUser } = useStore();
  const { tx, back, testLogin } = useApp();
  const [s, setS] = useState<Start | null>(null);
  const [state, setState] = useState<"wait" | "failed" | "offline">("wait");
  const done = useCallback((token: string, u: ApiUser) => { setToken(token); setUser(fromApiUser(u)); }, [setUser]);
  const start = useCallback(() => { setState("wait"); setS(null); api<Start>("/auth/app/start", { method: "POST" }).then(setS).catch(() => setState("offline")); }, []);
  // The test bot sends no messages, so test builds offer a made-up customer first.
  const [viaTg, setViaTg] = useState(!testLogin);
  useEffect(() => { if (viaTg) start(); }, [viaTg, start]);
  const signedIn = !!user;
  useEffect(() => { if (signedIn) back(); }, [signedIn, back]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `done` changes with every store update and must not restart the polling
  useEffect(() => {
    if (!s || state !== "wait") return;
    let asking = false;
    const ask = async () => {
      if (asking) return;
      asking = true;
      try {
        const r = await api<{ state: string; token?: string; user?: ApiUser }>("/auth/app/poll", { body: { poll: s.poll } });
        if (r.state === "ok") done(r.token!, r.user!); else if (r.state !== "pending") setState("failed");
      } catch { /* a missed check is retried */ } finally { asking = false; }
    };
    const id = setInterval(ask, 2000);
    document.addEventListener("visibilitychange", ask);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", ask); };
  }, [s, state]);
  const guest = () => api<{ token: string; user: ApiUser }>("/auth/guest", { method: "POST" }).then((r) => done(r.token, r.user)).catch(() => { setViaTg(true); setState("offline"); });
  if (!viaTg) return <Panel title={tx("testLogin")}><p>{tx("testLoginSub")}</p><button className="ca-btn" onClick={guest}>{tx("testLogin")}</button><button className="ca-textbtn" onClick={() => setViaTg(true)}>{tx("signIn")}</button></Panel>;
  return (
    <Panel title={tx("signIn")}>
      {state !== "wait" ? <><p>{tx(state === "offline" ? "offline" : "loginFail")}</p><button className="ca-btn" onClick={start}>{tx("retry")}</button></>
        : <><p>{tx("loginHow")}</p><div className="ca-number" aria-live="polite">{s?.number ?? "··"}</div>
          <button className="ca-btn tg" disabled={!s} onClick={() => s && openLink(s.url)}>{tx("openTg")}</button><p className="ca-sub center">{tx("loginWait")}</p></>}
      {testLogin && <button className="ca-textbtn" onClick={guest}>{tx("testLogin")}</button>}
    </Panel>
  );
}

/** Only while the server runs with test payments; real ones open in Telegram. */
function PaySheet() {
  const { lang, showToast } = useStore();
  const { tx, nav, back, orders, loadOrders } = useApp();
  const [busy, setBusy] = useState(false);
  const o = orders?.find((x) => x.id === nav.id), paid = !!o && o.status !== "awaiting_payment";
  useEffect(() => { if (paid) back(); }, [paid, back]);
  if (!o) return null;
  const pay = async () => { setBusy(true); await api(`/orders/${o.id}/demo-pay`, { method: "POST" }).catch(() => showToast(tx("error"))); await loadOrders(); setBusy(false); };
  return <Panel title={tx("testPay")}><p>{tx("testPaySub")}</p><button className="ca-btn" disabled={busy || paid} onClick={pay}>{tx("payBtn")} · {formatPrice(o.total, lang)}</button></Panel>;
}
