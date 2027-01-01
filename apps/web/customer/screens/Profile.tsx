"use client";

import Link from "next/link";
import { api } from "@/lib/api";
import { LANGS, pointById, products, type Lang } from "@/lib/data";
import { useStore } from "@/lib/store";
import { tgUrl } from "@/lib/telegram";
import { openLink } from "@/kit/phone";
import { useApp, useProducts } from "../state";
import { Ico, Pic, Title } from "../ui";

export function Profile() {
  const { l, lang, setLang, user, signOut } = useStore();
  const { on, tx, go, back, sheet, favs, fridgeId } = useApp();
  const { info } = useProducts();
  const point = pointById(fridgeId), liked = products.filter((p) => favs.includes(p.id));
  const choose = (id: Lang) => {
    setLang(id);
    if (user && id !== "en") api("/me", { method: "PUT", body: { lang: id === "ru" ? "ru" : "uz" } }).catch(() => {}); // bot messages follow
  };
  return (
    <div className="ca-screen">
      <div className="ca-backrow"><button className="ca-round" aria-label={tx("back")} onClick={back}><Ico n="back" size={22} w={2.4} /></button><Title>{tx("profile")}</Title></div>
      <div className="ca-me">{user?.photo_url ? <img src={user.photo_url} alt="" /> : <i>{user?.first_name[0] ?? "?"}</i>}<div><b>{user?.first_name ?? tx("guest")}</b><small>{tx(user ? "tgUser" : "guestSub")}</small></div></div>
      {!user && <button className="ca-btn tg" onClick={() => sheet("signin")}>{tx("signIn")}</button>}
      <h2 className="ca-h3">{tx("lang")}</h2>
      <div className="ca-langs">{LANGS.map((g) => <button key={g.id} aria-pressed={g.id === lang} onClick={() => choose(g.id)}>{g.name}</button>)}</div>
      {on("favourites") && <><h2 className="ca-h3">{tx("favs")}</h2>{liked.length ? <div className="ca-favs">{liked.map((p) => <button key={p.id} onClick={() => go({ s: "product", id: p.id })}><Pic p={p} size={260} /><b>{info(p).name}</b></button>)}</div> : <p className="ca-sub">{tx("noFavs")}</p>}</>}
      <div className="ca-rows">
        <button onClick={() => sheet("fridge")}>{tx("myFridge")}<span>{point && l(point.name)}</span></button>
        <Link href="/help/">{tx("help")}<Ico n="right" size={18} /></Link>
        <button onClick={() => openLink(tgUrl("group"))}>{tx("support")}<span>Telegram</span></button>
        {(user?.role === "provider" || user?.role === "admin" || user?.staff) && <Link href="/partner/">{tx("partnerApp")}<Ico n="right" size={18} /></Link>}
        {user?.role === "admin" && <Link href="/admin/">{tx("admin")}<Ico n="right" size={18} /></Link>}
        {user && <button onClick={signOut}>{tx("signOut")}</button>}
      </div>
    </div>
  );
}
