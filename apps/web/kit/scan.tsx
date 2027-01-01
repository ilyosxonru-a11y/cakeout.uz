"use client";

// Reading a QR code: with Telegram's own scanner, or with the camera (our Android app, Chrome).
import { useEffect, useRef } from "react";

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorClass = { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> };
const detectorClass = () => (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
type TgScan = { showScanQrPopup?: (p: { text?: string }, cb: (text: string) => boolean) => void; closeScanQrPopup?: () => void; isVersionAtLeast?: (v: string) => boolean };
const tg = () => window.Telegram?.WebApp as (TgScan & { initData?: string }) | undefined;

/** Which scanner this phone has: Telegram's, the camera, or none (then the code is typed in). */
export async function scannerHere(): Promise<"telegram" | "camera" | null> {
  const wa = tg();
  if (wa?.initData && wa.showScanQrPopup && wa.isVersionAtLeast?.("6.4")) return "telegram";
  const D = detectorClass();
  if (!D || !navigator.mediaDevices?.getUserMedia) return null;
  return (await D.getSupportedFormats?.().catch((): string[] => []))?.includes("qr_code") ? "camera" : null;
}
/** Telegram's scanner closes once `read` returns true. */
export const scanInTelegram = (text: string, read: (code: string) => boolean) => tg()?.showScanQrPopup?.({ text: text.slice(0, 64) }, read);

/** What the camera sees. Calls `read` with every code until it returns true. */
export function Scanner({ read, failed }: { read: (code: string) => boolean; failed: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const on = useRef({ read, failed });
  on.current = { read, failed };
  useEffect(() => {
    let stream: MediaStream | undefined, timer: ReturnType<typeof setTimeout>, gone = false;
    const stop = () => { for (const t of stream?.getTracks() ?? []) t.stop(); };
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        const v = video.current, D = detectorClass();
        if (gone || !v || !D) { stop(); return; }
        v.srcObject = stream;
        await v.play();
        const detector = new D({ formats: ["qr_code"] });
        const look = async () => {
          const found = v.readyState >= 2 ? await detector.detect(v).catch(() => []) : [];
          if (gone || found.some((c) => on.current.read(c.rawValue))) return;
          timer = setTimeout(look, 200);
        };
        look();
      } catch { if (!gone) on.current.failed(); }
    })();
    return () => { gone = true; clearTimeout(timer); stop(); };
  }, []);
  return <video ref={video} playsInline muted />;
}
