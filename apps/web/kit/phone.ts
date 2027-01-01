"use client";

// Differences between the places the apps run in: Telegram, our Android apps, a browser.
import { useEffect } from "react";
import { openTelegram } from "@/lib/telegram";

/** Inside our Android app (its web view adds this name). */
export const inAndroidApp = () => typeof navigator !== "undefined" && /CakeOutApp\//.test(navigator.userAgent);
export const openLink = (url: string) => { if (inAndroidApp()) window.location.href = url; else openTelegram(url); };
/** Directions open in the phone's map app or browser. Yandex Maps is the usual one in Uzbekistan. */
export const routeUrl = (p: { lat: number; lng: number }) => `https://yandex.com/maps/?rtext=~${p.lat},${p.lng}&rtt=auto`;

type Bar = { setHeaderColor?: (c: string) => void; BackButton?: { show(): void; hide(): void; onClick(f: () => void): void; offClick(f: () => void): void } };
const bar = () => window.Telegram?.WebApp as Bar | undefined;
/** Colours the phone's or Telegram's bars while a screen is open; white again after it. */
export function useBarColor(color: string) {
  useEffect(() => {
    const paint = (c: string) => {
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", c);
      (window as { CakeOutShell?: { bars: (c: string) => void } }).CakeOutShell?.bars(c); // our Android apps
      try { bar()?.setHeaderColor?.(c); } catch { /* old Telegram */ }
    };
    paint(color);
    return () => paint("#ffffff");
  }, [color]);
}
/** In Telegram: its own back arrow, shown when there is something to go back to. */
export function useBackButton(deep: boolean, back: () => void) {
  useEffect(() => {
    const b = bar()?.BackButton;
    if (!deep || !b) return;
    b.show(); b.onClick(back);
    return () => { b.offClick(back); b.hide(); };
  }, [deep, back]);
}

/** Keeps the screen on while this screen is open. */
export function useAwake() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | undefined, gone = false;
    (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<typeof lock> } }).wakeLock?.request("screen").then((w) => { if (gone) w?.release().catch(() => {}); else lock = w; }).catch(() => {});
    return () => { gone = true; lock?.release().catch(() => {}); };
  }, []);
}
