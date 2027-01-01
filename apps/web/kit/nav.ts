"use client";

// The screen lives in the address (?s=orders&id=…), so links from the bot and the phone's back button work.
import { useCallback, useEffect, useRef, useState } from "react";

type AnyNav = { s: string; sheet?: string };
// Telegram's sign-in data sits in the address after "#", so it must survive every screen change.
const urlOf = (n: AnyNav, home: string) => {
  const q = new URLSearchParams(Object.entries(n).filter(([k, v]) => v && !(k === "s" && v === home)) as [string, string][]).toString();
  return `${window.location.pathname}${q ? `?${q}` : ""}${window.location.hash}`;
};

/** `start` and `read` must not change between renders. `elsewhere` may send some screens to another page (it returns true then). */
export function useUrlNav<N extends AnyNav>(start: N, read: (q: URLSearchParams) => N, elsewhere?: (n: N) => boolean) {
  const [nav, setNav] = useState(start);
  const depth = useRef(0);
  useEffect(() => {
    const now = () => setNav(read(new URLSearchParams(window.location.search)));
    now();
    const pop = (e: PopStateEvent) => {
      depth.current = e.state?.depth ?? 0;
      now();
      requestAnimationFrame(() => window.scrollTo(0, e.state?.y ?? 0));
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, [read]);
  const go = useCallback((n: N) => {
    if (elsewhere?.(n)) return;
    window.history.replaceState({ ...window.history.state, y: window.scrollY }, "");
    depth.current += 1;
    window.history.pushState({ depth: depth.current }, "", urlOf(n, start.s));
    setNav(n);
    if (!n.sheet) window.scrollTo(0, 0);
  }, [elsewhere, start]);
  /** Show another screen in place of this one (the back button skips this one). */
  const replace = useCallback((n: N) => {
    window.history.replaceState({ depth: depth.current }, "", urlOf(n, start.s));
    setNav(n);
  }, [start]);
  const back = useCallback(() => {
    if (depth.current > 0) window.history.back();
    else replace(start); // opened straight on this screen (a link from the bot): there is nothing to go back to
  }, [replace, start]);
  return { nav, go, back, replace };
}
