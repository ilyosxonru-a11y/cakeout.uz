"use client";

// The bakery's own settings: working days, team, documents, language, help.
import Link from "next/link";
import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { openLink } from "@/kit/phone";
import { api, API_URL, ApiError, getToken } from "@/lib/api";
import { LANGS, type Lang } from "@/lib/data";
import { fmtDay } from "@/lib/dates";
import { useStore } from "@/lib/store";
import { tgUrl } from "@/lib/telegram";
import { useBaker } from "../state";
import type { TextKey } from "../texts";
import { BackRow, Chips, Field, Ico, Photo, Sheet, Stepper, useWords } from "../ui";
import { Account, PayoutSheet } from "./Money";

type Staff = { tg_id: number; first_name: string; username: string | null };
type Doc = { id: string; kind: string; status: "pending" | "approved" | "rejected"; note: string | null; uploaded_at: string };
const KINDS: Record<string, TextKey> = { license: "kindLicense", sanitary: "kindSanitary", certificate: "kindCertificate", id: "kindId", other: "kindOther" };
const WEEK = [1, 2, 3, 4, 5, 6, 7]; // Monday first, as on the server
const weekday = (d: number, lang: Lang) => fmtDay(`2024-01-0${d}`, lang, ["weekday"]); // 1 January 2024 was a Monday

export function Profile() {
  const { lang, setLang, user, signOut } = useStore();
  const { home, me, owner, tx, go, back, nav, sheet, run, busy, loadHome, loadMe } = useBaker();
  const [off, setOff] = useState<number[] | null>(null); // shown at once, until the server has answered
  const [staff, setStaff] = useState<Staff[]>([]);
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const b = home!.bakery, days = off ?? b.daysOff;
  const load = useCallback(() => {
    if (!owner) return;
    api<Staff[]>("/provider/staff").then(setStaff).catch(() => {});
    api<Doc[]>("/provider/documents").then(setDocs).catch(() => {});
  }, [owner]);
  useEffect(() => { load(); }, [load]);
  const settings = (body: object) => run(() => api("/provider/settings", { method: "PATCH", body }));
  const flipDay = async (d: number) => { const next = days.includes(d) ? days.filter((x) => x !== d) : [...days, d]; setOff(next); await settings({ daysOff: next }); await loadHome(); setOff(null); };
  const choose = (id: Lang) => { setLang(id); if (id !== "en") api("/me", { method: "PUT", body: { lang: id === "ru" ? "ru" : "uz" } }).catch(() => {}); }; // bot messages follow
  const dismiss = async (s: Staff) => { await run(() => api(`/provider/staff/${s.tg_id}`, { method: "DELETE" }), tx("removed")); load(); };
  const leave = () => run(async () => { await api("/provider/test-bakery", { body: { leave: true } }); await loadMe(); });
  const paper: TextKey | null = !docs || b.test ? null : docs.some((d) => d.status === "rejected") ? "docsBad" : docs.some((d) => d.status === "pending") ? "docsWait" : docs.length ? "docsOk" : "docsNone";
  return (
    <div className="ca-screen">
      <BackRow title={tx("profile")} />
      <div className="ca-me ba-card"><Photo id={b.photo} size={120} /><div><b>{b.name}</b><small>{tx(!owner ? "staffOf" : b.test ? "sample" : paper ?? "profile")}</small></div></div>

      {owner && <>
        <h2 className="ca-h2">{tx("daysQ")}</h2><p className="ca-sub">{tx("daysSub")}</p>
        <div className="ba-week">{WEEK.map((d) => <button key={d} aria-pressed={!days.includes(d)} disabled={busy} onClick={() => flipDay(d)}>{weekday(d, lang)}</button>)}</div>

        <h2 className="ca-h2 ba-h">{tx("team")}</h2>
        <div className="ba-person"><i>{user?.first_name[0] ?? "?"}</i><span><b>{user?.first_name} ({tx("you")})</b><small>{tx("ownerCan")}</small></span></div>
        {staff.map((s) => <div key={s.tg_id} className="ba-person"><i>{s.first_name[0]}</i><span><b>{s.first_name}</b><small>{s.username ? `@${s.username} · ` : ""}{tx("staffCan")}</small></span><button className="ca-round" aria-label={`${tx("removeStaff")}: ${s.first_name}`} disabled={busy} onClick={() => dismiss(s)}><Ico n="close" size={20} /></button></div>)}
        <button className="ca-btn soft" onClick={() => sheet("invite")}><Ico n="plus" size={20} w={2.6} />{tx("addStaff")}</button>

        <div className="ca-rows">
          <button onClick={() => sheet("hour")}>{tx("lastHour")}<span>{String(b.cutoffHour).padStart(2, "0")}:00</span></button>
          <button onClick={() => sheet("docs")}>{tx("docs")}{docs?.length ? <span>{docs.length}</span> : <Ico n="right" size={18} />}</button>
          <button onClick={() => sheet("low")}>{tx("lowT")}<Ico n="right" size={18} /></button>
          <button onClick={() => sheet("payout")}>{tx("payAccount")}<span>{b.test ? tx("sample") : <Account p={me?.supplier?.payout} />}</span></button>
        </div>
      </>}

      <h2 className="ca-h3">{tx("lang")}</h2>
      <div className="ca-langs">{LANGS.map((g) => <button key={g.id} aria-pressed={g.id === lang} onClick={() => choose(g.id)}>{g.name}</button>)}</div>
      <div className="ca-rows">
        <button onClick={() => go({ s: "help" })}>{tx("help")}<Ico n="right" size={18} /></button>
        <Link href="/">{tx("site")}<Ico n="right" size={18} /></Link>
        {b.test && <button disabled={busy} onClick={leave}>{tx("leave")}</button>}
        <button onClick={() => { back(); signOut(); }}>{tx("signOut")}</button>
      </div>

      {nav.sheet === "invite" && <InviteSheet />}
      {nav.sheet === "hour" && <HourSheet hour={b.cutoffHour} save={async (cutoffHour) => { await settings({ cutoffHour }); await loadHome(); }} />}
      {nav.sheet === "docs" && <DocsSheet docs={docs ?? []} reload={load} />}
      {nav.sheet === "low" && <LowSheet />}
      {nav.sheet === "payout" && <PayoutSheet />}
    </div>
  );
}

/** One link for one person. Opening it in Telegram puts them on the team. */
function InviteSheet() {
  const { tx, why } = useBaker();
  const { showToast } = useStore();
  const [link, setLink] = useState("");
  const [failed, setFailed] = useState("");
  const make = () => { setFailed(""); api<{ link: string }>("/provider/staff/invites", { method: "POST" }).then((r) => setLink(r.link)).catch((e) => setFailed(why(e))); };
  // biome-ignore lint/correctness/useExhaustiveDependencies: one link each time the panel opens
  useEffect(() => { make(); }, []);
  const copy = () => navigator.clipboard?.writeText(link).then(() => showToast(tx("copied"))).catch(() => {});
  return (
    <Sheet title={tx("addStaff")}>
      <p>{tx("inviteSub")}</p>
      {failed ? <><p className="ca-bad">{failed}</p><button className="ca-btn soft" onClick={make}>{tx("retry")}</button></> : <>
        <p className="ba-code">{link || "···"}</p>
        <button className="ca-btn tg" disabled={!link} onClick={() => openLink(`https://t.me/share/url?url=${encodeURIComponent(link)}`)}>{tx("share")}</button>
        <button className="ca-btn soft" disabled={!link} onClick={copy}>{tx("copy")}</button>
      </>}
    </Sheet>
  );
}

function HourSheet({ hour, save }: { hour: number; save: (h: number) => Promise<void> }) {
  const { tx, back, busy } = useBaker();
  const [h, setH] = useState(hour);
  return <Sheet title={tx("lastHour")}><p>{tx("lastHourSub")}</p><div className="ca-headrow ba-line"><b>{tx("lastHour")}</b><Stepper value={h} label={`${String(h).padStart(2, "0")}:00`} min={6} max={24} less={() => setH(h - 1)} more={() => setH(h + 1)} /></div><button className="ca-btn" disabled={busy} onClick={async () => { if (h !== hour) await save(h); back(); }}>{tx("save")}</button></Sheet>;
}

function DocsSheet({ docs, reload }: { docs: Doc[]; reload: () => void }) {
  const { tx, run, busy } = useBaker();
  const { stamp } = useWords();
  const [kind, setKind] = useState("sanitary");
  const auth = { authorization: `Bearer ${getToken()}` };
  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await run(async () => {
      const r = await fetch(`${API_URL}/provider/documents?kind=${kind}`, { method: "POST", headers: { "content-type": file.type, ...auth }, body: file });
      if (!r.ok) throw new ApiError(r.status, ((await r.json().catch(() => ({}))) as { error?: string }).error ?? "upload_failed");
    }, tx("docSent"));
    reload();
  };
  const show = (id: string) => run(async () => { const r = await fetch(`${API_URL}/documents/${id}/file`, { headers: auth }); if (!r.ok) throw new ApiError(r.status, "not_found"); window.open(URL.createObjectURL(await r.blob()), "_blank", "noopener"); });
  return (
    <Sheet title={tx("docs")}>
      <p>{tx("docsSub")}</p>
      {docs.map((d) => <button key={d.id} className="ba-person" onClick={() => show(d.id)}><i><Ico n="doc" size={20} /></i><span><b>{tx(KINDS[d.kind] ?? "kindOther")}</b><small>{stamp(d.uploaded_at)}{d.note ? ` · ${d.note}` : ""}</small></span><small className={d.status === "approved" ? "now" : d.status === "pending" ? "later" : "ca-bad"}>{tx(d.status === "approved" ? "ok" : d.status === "pending" ? "wait" : "no")}</small></button>)}
      <h3 className="ca-h3">{tx("docAdd")}</h3>
      <Chips all={Object.entries(KINDS).map(([id, k]) => ({ id, name: tx(k) }))} on={(id) => id === kind} flip={setKind} />
      <label className={`ca-btn ${busy ? "wait" : ""}`}><Ico n="plus" size={20} w={2.6} />{tx("docAdd")}<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={busy} onChange={upload} /></label>
    </Sheet>
  );
}

/** When the bot says that a fridge is running low, for each way of selling. */
function LowSheet() {
  const { tx, run, busy, back } = useBaker();
  const { lang } = useStore();
  const [v, setV] = useState<{ whole: string; portion: string; kg: string } | null>(null);
  useEffect(() => { api<{ whole: number; portion: number; kgG: number }>("/provider/low-stock").then((r) => setV({ whole: String(r.whole), portion: String(r.portion), kg: (r.kgG / 1000).toLocaleString(lang === "en" ? "en" : "ru") })).catch(() => {}); }, [lang]);
  const n = (s: string) => Number(s.replace(",", "."));
  const save = () => run(async () => { await api("/provider/low-stock", { method: "PUT", body: { whole: Math.round(n(v!.whole)), portion: Math.round(n(v!.portion)), kgG: Math.round(n(v!.kg) * 1000) } }); back(); }, tx("saved"));
  return (
    <Sheet title={tx("lowT")}>
      <p>{tx("lowSub")}</p>
      {v ? <div className="ba-two three">{(["whole", "portion", "kg"] as const).map((k) => <Field key={k} label={k === "kg" ? `${tx("kg")}, kg` : tx(k)} inputMode={k === "kg" ? "decimal" : "numeric"} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />)}</div> : <div className="ba-bone wait" />}
      <button className="ca-btn" disabled={busy || !v} onClick={save}>{tx("save")}</button>
    </Sheet>
  );
}

const FAQ: [TextKey, TextKey][] = [["h1q", "h1a"], ["h2q", "h2a"], ["h3q", "h3a"], ["h4q", "h4a"], ["h5q", "h5a"], ["h6q", "h6a"]];
export function Help() {
  const { tx } = useBaker();
  return (
    <div className="ca-screen">
      <BackRow title={tx("help")} />
      {FAQ.map(([q, a], i) => <details key={q} className="ba-faq" open={!i}><summary>{tx(q)}<Ico n="down" size={20} /></summary><p>{tx(a)}</p></details>)}
      <div className="ba-ask"><p className="ca-sub">{tx("askUs")}</p><button className="ca-btn tg" onClick={() => openLink(tgUrl("group"))}>{tx("supportGroup")}</button></div>
    </div>
  );
}
