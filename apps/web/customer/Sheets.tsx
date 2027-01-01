"use client";

// Panels that slide up: choose a fridge, sign in, test payment. The phone's back button closes them.
import { useEffect, useState, type ReactNode } from "react";
import { LoginSteps, useLogin } from "@/kit/login";
import { Panel as KitPanel } from "@/kit/Panel";
import { api } from "@/lib/api";
import { formatPrice, pointById, points, products, regions } from "@/lib/data";
import { readyIn } from "@/lib/sale";
import { useStore } from "@/lib/store";
import { useApp } from "./state";
import { Ico } from "./ui";

export function Sheets() {
  const { nav } = useApp();
  return nav.sheet === "fridge" ? <FridgeSheet /> : nav.sheet === "signin" ? <SignInSheet /> : nav.sheet === "pay" ? <PaySheet /> : null;
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  const { back, tx } = useApp();
  return <KitPanel title={title} close={tx("close")} onClose={back}>{children}</KitPanel>;
}

function FridgeSheet() {
  const { l, pointId, setPointId, stock } = useStore();
  const { tx, go, back, fridgeId } = useApp();
  const here = pointById(fridgeId)?.region;
  const count = (id: string) => products.filter((p) => readyIn(stock, id, p)).length;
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

function SignInSheet() {
  const { user } = useStore();
  const { tx, back, testLogin, telegram } = useApp();
  const [viaTg, setViaTg] = useState(!testLogin); // test builds offer a made-up customer first
  const login = useLogin(viaTg);
  const signedIn = !!user;
  useEffect(() => { if (signedIn) back(); }, [signedIn, back]);
  const guest = async () => { if (!(await login.guest())) setViaTg(true); };
  if (!viaTg) return <Panel title={tx("testLogin")}><p>{tx("testLoginSub")}</p><button className="ca-btn" onClick={guest}>{tx("testLogin")}</button>{telegram && <button className="ca-textbtn" onClick={() => setViaTg(true)}>{tx("signIn")}</button>}</Panel>;
  return <Panel title={tx("signIn")}><LoginSteps login={login} tx={tx} />{testLogin && <button className="ca-textbtn" onClick={guest}>{tx("testLogin")}</button>}</Panel>;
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
