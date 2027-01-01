"use client";

// Signing in with Telegram from a browser or the Android apps: the bot shows three numbers, the right one is on this screen.
import { useCallback, useEffect, useState } from "react";
import { api, setToken, type ApiUser } from "@/lib/api";
import { fromApiUser, useStore } from "@/lib/store";
import { openLink } from "./phone";

type Start = { poll: string; number: string; url: string };
/** Starts once `active` is true. `guest` signs in a made-up person; only the test site allows that. */
export function useLogin(active: boolean) {
  const { setUser } = useStore();
  const [s, setS] = useState<Start | null>(null);
  const [state, setState] = useState<"wait" | "failed" | "offline">("wait");
  const done = useCallback((token: string, u: ApiUser) => { setToken(token); setUser(fromApiUser(u)); }, [setUser]);
  const start = useCallback(() => { setState("wait"); setS(null); api<Start>("/auth/app/start", { method: "POST" }).then(setS).catch(() => setState("offline")); }, []);
  useEffect(() => { if (active) start(); }, [active, start]);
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
  const guest = () => api<{ token: string; user: ApiUser }>("/auth/guest", { method: "POST" }).then((r) => { done(r.token, r.user); return true; }).catch(() => { setState("offline"); return false; });
  return { number: s?.number ?? null, url: s?.url ?? null, state, start, guest };
}

type Key = "offline" | "loginFail" | "retry" | "loginHow" | "openTg" | "loginWait";
/** The number to choose in the bot, or what went wrong. */
export const LoginSteps = ({ login, tx }: { login: ReturnType<typeof useLogin>; tx: (k: Key) => string }) => login.state !== "wait"
  ? <><p>{tx(login.state === "offline" ? "offline" : "loginFail")}</p><button className="ca-btn" onClick={login.start}>{tx("retry")}</button></>
  : <><p>{tx("loginHow")}</p><div className="ca-number" aria-live="polite">{login.number ?? "··"}</div>
    <button className="ca-btn tg" disabled={!login.url} onClick={() => login.url && openLink(login.url)}>{tx("openTg")}</button><p className="ca-sub center">{tx("loginWait")}</p></>;
