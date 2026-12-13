"use client";

// Fridge door simulator (admins). Stands in for the QR reader mounted on each refrigerator:
// pick the fridge, scan the customer's QR with the camera (or type the backup code) and the
// server decides whether the door opens. Real readers call the same POST /locker/scan with LOCKER_KEY.
import { useEffect, useRef, useState } from "react";
import { pointById, points, type L10n } from "@/lib/data";
import { fmtWeight, type Variant } from "@/lib/sale";
import { useStore } from "@/lib/store";
import { api, apiEnabled } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { SignIn } from "@/components/Telegram";
import type { Key } from "@/lib/i18n";

type ScanResult = { open: true; orderId: string; compartmentId: string; cell: string | null; items: { product_id: string; variant: Variant; qty: number; name: L10n | null; unit_weight_g: number | null }[] } | { open: false; reason: string; pointId?: string };

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
const hasDetector = () => typeof window !== "undefined" && "BarcodeDetector" in window;

export default function LockerPage() {
  const { t, l, lang, user } = useStore();
  const [pointId, setPointId] = useState(points[0]?.id ?? "");
  const [code, setCode] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [camera, setCamera] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const lastScan = useRef("");

  const scan = async (value: string) => {
    if (!value.trim() || busy) return;
    setBusy(true);
    try {
      setCollected(null);
      setResult(await api<ScanResult>("/locker/scan", { body: { pointId, code: value.trim() } }));
    } catch (e) {
      setResult({ open: false, reason: (e as { code?: string }).code ?? "error" });
    } finally {
      setBusy(false);
      setCode("");
    }
  };

  // Camera reader: BarcodeDetector (Chrome / Android / Telegram on Android). Others paste the code.
  useEffect(() => {
    if (!camera || !hasDetector()) return;
    let stream: MediaStream | null = null;
    let stop = false;
    const detector = new (window as unknown as { BarcodeDetector: new (o: object) => Detector }).BarcodeDetector({ formats: ["qr_code"] });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        while (!stop) {
          const found = await detector.detect(video.current).catch(() => []);
          const v = found[0]?.rawValue;
          if (v && v !== lastScan.current) { lastScan.current = v; await scan(v); }
          await new Promise((r) => setTimeout(r, 300));
        }
      } catch {
        setCamera(false);
      }
    })();
    return () => { stop = true; for (const tr of stream?.getTracks() ?? []) tr.stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, pointId]);

  // A refused scan clears after a few seconds. An opened compartment stays open until its door is closed —
  // that door-closed event (from the real sensor, or the button below) is what marks the order collected.
  useEffect(() => {
    if (!result || result.open) return;
    const timer = setTimeout(() => { setResult(null); lastScan.current = ""; }, 5000);
    return () => clearTimeout(timer);
  }, [result]);
  const [collected, setCollected] = useState<string | null>(null);
  const [temp, setTemp] = useState("4.0");
  const [sensorMsg, setSensorMsg] = useState<string | null>(null);
  const sendEvent = (body: object) => api<{ collected?: string; alert?: string; recovered?: string }>("/locker/events", { body: { pointId, ...body } });
  const closeDoor = async () => {
    if (!result?.open) return;
    const r = await sendEvent({ type: "door_closed", compartmentId: result.compartmentId });
    setCollected(r.collected ?? null);
    setResult(null); lastScan.current = "";
  };

  if (!apiEnabled) return <div className="container empty"><div className="notice">{t("api_off")}</div></div>;
  if (!user) return <div className="container empty"><SignIn big /></div>;
  if (user.role !== "admin") return <div className="container empty"><p className="muted">{t("lk_admin_only")}</p></div>;
  const point = pointById(pointId);

  return (
    <div className="container locker">
      <div className="page-head" style={{ marginBottom: 16 }}>
        <h1>{t("lk_title")}</h1>
        <p className="muted">{t("lk_sub")}</p>
      </div>
      <div className="chips">
        {points.map((p) => <button key={p.id} className={`chip ${pointId === p.id ? "on" : ""}`} onClick={() => { setPointId(p.id); setResult(null); }}>{l(p.name)}</button>)}
      </div>

      <div className="lk-grid">
        <div className={`lk-fridge ${result ? (result.open ? "open" : "deny") : ""}`}>
          <div className="lk-top"><Icon name="locker" size={18} /> {point ? l(point.name) : ""}</div>
          <div className="lk-door">
            <div className="lk-panel">
              {result?.open ? <Icon name="check" size={46} /> : <Icon name="shield" size={40} />}
              <b>{result ? (result.open ? t("lk_open") : t(`lk_r_${result.reason}` as Key) || result.reason) : t("lk_closed")}</b>
              {result?.open && <span>#{result.orderId}{result.cell ? ` · ${t("ticket_cell")} ${result.cell}` : ""}</span>}
            </div>
          </div>
        </div>

        <div className="lk-side">
          {camera ? (
            <div className="lk-cam">
              <video ref={video} playsInline muted />
              <button className="btn ghost small" onClick={() => setCamera(false)}>{t("lk_cam_off")}</button>
            </div>
          ) : (
            hasDetector() && <button className="btn" onClick={() => setCamera(true)}><Icon name="ticket" size={18} /> {t("lk_cam_on")}</button>
          )}
          <form className="lk-form" onSubmit={(e) => { e.preventDefault(); scan(code); }}>
            <label>{t("lk_paste")}
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="CO2.XXXXXXXX.… / 123456" autoComplete="off" />
            </label>
            <button className="btn" disabled={busy || !code.trim()}>{t("lk_scan")}</button>
          </form>
          {collected && !result && <div className="notice lk-done">✅ {t("lk_collected", { id: collected })}</div>}
          {result?.open && (
            <div className="lk-items">
              <button className="btn small" style={{ marginBottom: 8 }} onClick={closeDoor}>{t("lk_close_door")}</button>
              <b>{t("lk_take")}</b>
              <ul>
                {result.items.map((i) => (
                  <li key={i.product_id + i.variant}>{i.name ? l(i.name) : i.product_id} · {t(`v_${i.variant}` as Key)} · {i.variant === "kg" ? fmtWeight(i.qty * 100, lang) : `${fmtWeight(i.unit_weight_g, lang)} × ${i.qty}`}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="lk-sensors">
            <b>{t("lk_sensors")}</b>
            <div className="dc-upload">
              <input className="fs-input" inputMode="decimal" value={temp} onChange={(e) => setTemp(e.target.value)} aria-label="°C" /> °C
              <button className="btn ghost small" onClick={async () => {
                const r = await sendEvent({ type: "temperature", value: Number(temp.replace(",", ".")) }).catch(() => null);
                setSensorMsg(r?.alert ? t("lk_temp_alert") : r?.recovered ? t("lk_temp_ok_again") : t("lk_sent"));
              }}>{t("lk_send_temp")}</button>
              <button className="btn ghost small" onClick={async () => { await sendEvent({ type: "heartbeat" }).catch(() => null); setSensorMsg(t("lk_sent")); }}>{t("lk_heartbeat")}</button>
            </div>
            {sensorMsg && <span className="meta">{sensorMsg}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
