"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { openTelegram, TG, tgLabel, tgLive, tgUrl, type TgTarget, type TgUser } from "@/lib/telegram";
import { Icon } from "./Icon";

export function TelegramLogo({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="12" r="12" fill="#229ED9" />
      <path fill="#fff" d="M5.4 11.8 16.9 7.3c.5-.2 1 .1.8.9l-2 9.3c-.1.6-.5.8-1 .5l-3-2.2-1.4 1.4c-.2.2-.3.3-.6.3l.2-3.1 5.6-5.1c.2-.2 0-.3-.4-.1l-6.9 4.4-3-.9c-.6-.2-.7-.6.2-.9Z" />
    </svg>
  );
}

/** A link into Telegram. Until that account is live it shows a "coming soon" toast instead. */
export function TgLink({ target, start, className, children }: { target: TgTarget; start?: string; className?: string; children: ReactNode }) {
  const { t, showToast } = useStore();
  const url = tgUrl(target, start);
  return (
    <a
      href={url}
      className={className}
      target="_blank"
      rel="noopener"
      onClick={(e) => {
        e.preventDefault();
        if (tgLive(target)) openTelegram(url);
        else showToast(t("tg_soon"));
      }}
    >
      {children}
    </a>
  );
}

/** Header sign-in: Telegram Login Widget on the web, automatic inside the Mini App. */
export function SignIn({ big = false, label }: { big?: boolean; label?: string } = {}) {
  const { t, user, signInWidget, signOut, showToast } = useStore();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const widget = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || !widget.current) return;
    window.onTelegramAuth = (u) => {
      // The API verifies the widget's signature with the bot token before issuing a session.
      signInWidget(u as TgUser & Record<string, unknown>).then(() => setOpen(false)).catch(() => showToast(t("tg_soon")));
    };
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://telegram.org/js/telegram-widget.js?22";
    s.setAttribute("data-telegram-login", TG.bot.username);
    s.setAttribute("data-size", "large");
    s.setAttribute("data-radius", "12");
    s.setAttribute("data-request-access", "write");
    s.setAttribute("data-onauth", "onTelegramAuth(user)");
    widget.current.innerHTML = "";
    widget.current.appendChild(s);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (user && big) return null; // the page shows its own signed-in state
  if (user) {
    const initials = (user.first_name[0] ?? "") + (user.last_name?.[0] ?? "");
    return (
      <div className="user-menu">
        <button className="user-btn" onClick={() => setMenu(!menu)} aria-expanded={menu}>
          {user.photo_url ? <img src={user.photo_url} alt="" /> : <span className="avatar">{initials}</span>}
          <span className="user-name">{user.first_name}</span>
        </button>
        {menu && (
          <div className="user-pop">
            <div className="muted" style={{ fontSize: ".82rem" }}>{user.username ? `@${user.username}` : user.first_name}</div>
            <Link href="/profile/" onClick={() => setMenu(false)}>{t("pf_title")}</Link>
            <Link href="/orders/" onClick={() => setMenu(false)}>{t("my_orders")}</Link>
            {(user.role === "provider" || user.role === "admin" || user.staff) && <Link href="/partner/" onClick={() => setMenu(false)}>{t("pa_title")}</Link>}
            {user.owner && <Link href="/owner/" onClick={() => setMenu(false)}>{t("ow_title")}</Link>}
            {user.role === "admin" && <Link href="/admin/" onClick={() => setMenu(false)}>{t("adm_title")}</Link>}
            <button onClick={() => { signOut(); setMenu(false); }}>{t("tg_signout")}</button>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <button
        className={big ? "btn tg" : "tg-btn"}
        onClick={() => (TG.bot.live ? setOpen(true) : showToast(t("tg_soon")))}
        aria-label={label ?? t("tg_signin")}
      >
        <TelegramLogo size={big ? 20 : 18} />
        <span className={big ? "" : "tg-btn-label"}>{label ?? t("tg_signin")}</span>
      </button>
      {open && createPortal(
        <div className="modal-back" onClick={() => setOpen(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label={t("tg_signin_t")} onClick={(e) => e.stopPropagation()}>
            <button className="icon-btn modal-x" onClick={() => setOpen(false)} aria-label="Close"><Icon name="close" size={18} /></button>
            <TelegramLogo size={56} />
            <h2>{t("tg_signin_t")}</h2>
            <p className="muted">{t("tg_signin_d")}</p>
            <div ref={widget} className="tg-widget" />
          </div>
        </div>,
        // Render at <body> level: the sticky header's backdrop-filter would otherwise trap the overlay.
        document.body,
      )}
    </>
  );
}

export function Toast() {
  const { toast } = useStore();
  if (!toast) return null;
  return (
    <div className="toast" role="status">
      <TelegramLogo size={18} />
      {toast}
    </div>
  );
}

/** Home-page block: Mini App, Channel, Group. */
export function TelegramHub() {
  const { t } = useStore();
  const items: { target: TgTarget; icon: "cart" | "send" | "chef"; title: string; desc: string; btn: string; handle: string }[] = [
    { target: "miniapp", icon: "cart", title: t("tg_app_t"), desc: t("tg_app_d"), btn: t("tg_app_btn"), handle: `@${TG.bot.username}` },
    { target: "channel", icon: "send", title: t("tg_channel_t"), desc: t("tg_channel_d"), btn: t("tg_channel_btn"), handle: tgLabel("channel") },
    { target: "group", icon: "chef", title: t("tg_group_t"), desc: t("tg_group_d"), btn: t("tg_group_btn"), handle: tgLabel("group") },
  ];
  return (
    <div className="tg-hub">
      <div className="tg-hub-head">
        <TelegramLogo size={44} />
        <div>
          <h2>{t("tg_title")}</h2>
          <p>{t("tg_sub")}</p>
        </div>
      </div>
      <div className="tg-cards">
        {items.map((it) => (
          <div className="tg-card" key={it.target}>
            <div className="tg-card-ico"><Icon name={it.icon} size={22} /></div>
            <b>{it.title}</b>
            <span className="tg-handle">{it.handle}</span>
            <p>{it.desc}</p>
            <TgLink target={it.target} className="btn tg small">{it.btn} <Icon name="arrow" size={16} /></TgLink>
          </div>
        ))}
      </div>
    </div>
  );
}
