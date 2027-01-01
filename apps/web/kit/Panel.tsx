"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** A panel that slides up over the screen. Escape, the dark area and the phone's back button close it. */
export function Panel({ title, close, onClose, children }: { title: string; close: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", key); document.body.style.overflow = ""; before?.focus?.({ preventScroll: true }); };
  }, [onClose]);
  return <div className="ca-sheet"><button className="veil" aria-label={close} onClick={onClose} /><div ref={box} className="box" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}><h2 className="ca-h2">{title}</h2>{children}</div></div>;
}
