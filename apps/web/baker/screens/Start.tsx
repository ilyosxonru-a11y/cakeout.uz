"use client";

// What comes before the app opens: signing in, the application, waiting for approval, the payout account.
import { useEffect, useState } from "react";
import { LoginSteps, useLogin } from "@/kit/login";
import { openLink } from "@/kit/phone";
import { Photo } from "@/kit/ui";
import { api } from "@/lib/api";
import { categories, regions } from "@/lib/data";
import { useStore } from "@/lib/store";
import { tgUrl } from "@/lib/telegram";
import { useBaker } from "../state";
import { Area, Chips, Field, Loading, Retry, Title } from "../ui";
import { PayForm } from "./Money";

export function Start() {
  const { access, tx, loadMe, loadHome, testSite, telegram, run, me } = useBaker();
  const { l, user, signOut } = useStore();
  const [viaTg, setViaTg] = useState(false);
  const [entering, setEntering] = useState(false); // the sample bakery: several steps, shown as one
  const login = useLogin(viaTg && !user);
  useEffect(() => { if (user) setViaTg(false); }, [user]);

  const sample = async () => {
    const invited = new URLSearchParams(window.location.search).has("staff"); // the invitation itself puts them on the team
    setEntering(true);
    await run(async () => { if (!user && !(await login.guest())) return; if (!invited) await api("/provider/test-bakery", { method: "POST" }); await loadMe(); });
    setEntering(false);
  };
  const tryIt = testSite && <div className="ba-try"><button className="ca-btn" onClick={sample}>{tx("tryIt")}</button><p className="ca-sub">{tx("trySub")}</p></div>;
  const out = <button className="ca-textbtn" onClick={signOut}>{tx("signOut")}</button>;
  const ask = <div className="ba-ask"><p className="ca-sub">{tx("askUs")}</p><button className="ca-btn tg" onClick={() => openLink(tgUrl("group"))}>{tx("supportGroup")}</button></div>;

  if (entering || access === "loading") return <Loading />;
  if (access === "offline") return <Retry again={() => { loadMe(); loadHome(); }} />;
  if (access === "off" || access === "signin") return (
    <div className="ba-hello">
      <Photo id={categories[0]?.photo} size={900} alt="" />
      <div className="ca-screen">
        <Title>{tx("hello")}</Title>
        <p className="ca-sub">{tx("helloSub")}</p>
        {viaTg ? <LoginSteps login={login} tx={tx} /> : <>{tryIt}{telegram && <button className={`ca-btn ${testSite ? "soft" : "tg"}`} disabled={access === "off"} onClick={() => setViaTg(true)}>{tx("signIn")}</button>}</>}
      </div>
    </div>
  );
  const s = me?.supplier, name = s?.name ?? me?.staffOf?.name;
  return (
    <div className="ca-screen">
      {access === "apply" ? <><Title>{tx("applyT")}</Title><p className="ca-sub">{tx("applySub")}</p>{tryIt}<Apply cities={regions.map((r) => ({ id: r.id, name: l(r.name) }))} /></>
        : access === "payout" ? <><Title>{tx("payT")}</Title><p className="ca-sub">{tx("paySub")}</p><PayForm /></>
        : <><Title>{tx(access === "pending" ? "pendingT" : access === "rejected" ? "rejectedT" : "pausedT")}</Title><p className="ca-h3">{name}</p>{access === "pending" && <p>{tx("pendingSub")}</p>}{tryIt}{ask}</>}
      {out}
    </div>
  );
}

function Apply({ cities }: { cities: { id: string; name: string }[] }) {
  const { tx, run, busy, loadMe } = useBaker();
  const [v, setV] = useState({ name: "", phone: "+998 ", about: "" });
  const [where, setWhere] = useState<string[]>([]);
  const send = () => run(async () => { await api("/provider/apply", { body: { ...v, regions: where } }); await loadMe(); });
  return (
    <form onSubmit={(e) => { e.preventDefault(); send(); }}>
      <Field label={tx("bakeryName")} required maxLength={80} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
      <Field label={tx("phone")} type="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} />
      <Area label={tx("about")} maxLength={500} value={v.about} onChange={(e) => setV({ ...v, about: e.target.value })} />
      <h2 className="ba-label">{tx("cities")}</h2>
      <Chips all={cities} on={(id) => where.includes(id)} flip={(id) => setWhere(where.includes(id) ? where.filter((x) => x !== id) : [...where, id])} />
      <button className="ca-btn" disabled={busy || !v.name.trim() || !where.length}>{tx("applyBtn")}</button>
    </form>
  );
}
