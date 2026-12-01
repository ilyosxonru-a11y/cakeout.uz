"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useStore } from "@/lib/store";
import { Icon } from "./Icon";
import { fmtStamp } from "@/lib/dates";

/** The pickup QR the fridge reader scans to open the door, with the 6-digit backup code. */
export function QrTicket({ qr, code, point, cell, expiresAt }: { qr: string; code?: string | null; point?: string; cell?: string | null; expiresAt?: string | null }) {
  const { t, lang } = useStore();
  const [svg, setSvg] = useState("");
  useEffect(() => {
    QRCode.toString(qr, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#2b1d16", light: "#ffffff" } }).then(setSvg).catch(() => setSvg(""));
  }, [qr]);
  return (
    <div className="ticket qr-ticket">
      <div className="ticket-head"><span className="ok"><Icon name="check" size={15} /></span>{t("qr_title")}</div>
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: SVG generated locally by the qrcode library from our own signed payload, never from user input */}
      <div className="qr-box" role="img" aria-label={t("qr_title")} dangerouslySetInnerHTML={{ __html: svg }} />
      <p className="qr-hint">{t("qr_hint")}</p>
      {code && <div className="qr-code"><span>{t("backup_code")}</span><b>{code.slice(0, 3)} {code.slice(3)}</b></div>}
      {expiresAt && <p className="qr-hint">{t("qr_valid_until", { t: fmtStamp(expiresAt, lang) })} · {t("qr_single_use")}</p>}
      {(point || cell) && <div className="ticket-foot"><span>{point}</span>{cell && <span>{t("ticket_cell")} {cell}</span>}</div>}
    </div>
  );
}
