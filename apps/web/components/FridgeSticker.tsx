"use client";

// Admin: the sticker on a fridge. Bakers scan it in the CakeOut Hamkor app (or type its six digits) to open the doors.
// The sticker is a small page of its own in a frame, so exactly what is shown here gets printed.
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { useStore } from "@/lib/store";

const safe = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const sticker = (name: string, code: string, svg: string) => `<!doctype html><html lang="uz"><meta charset="utf-8"><title>CakeOut: ${safe(name)}</title><style>
  @page { margin: 12mm } * { box-sizing: border-box; margin: 0 } body { font-family: Onest, Arial, sans-serif; color: #1d1519; -webkit-print-color-adjust: exact; print-color-adjust: exact }
  main { width: 300px; margin: 0 auto; padding: 18px 20px 16px; border: 3px solid #d11f4c; border-radius: 22px; text-align: center }
  h1 { font-size: 22px; color: #d11f4c } svg { display: block; width: 224px; height: 224px; margin: 10px auto 6px } .code { font-size: 38px; font-weight: 800; letter-spacing: .06em }
  p { margin-top: 6px; font-size: 13px; line-height: 1.35 } small { display: block; margin-top: 10px; font-size: 12px; color: #6a6066 }
</style><main><h1>CakeOut Hamkor</h1>${svg}<div class="code">${code.slice(0, 3)} ${code.slice(3)}</div>
<p>Qandolatchilar uchun: ilovada skanerlang yoki kodni kiriting.</p><p>Для кондитеров: отсканируйте в приложении или введите код.</p><small>${safe(name)}</small></main></html>`;

export function FridgeSticker({ id, name, code, renew }: { id: string; name: string; code: string; renew: () => Promise<void> }) {
  const { t } = useStore();
  const frame = useRef<HTMLIFrameElement>(null);
  const [svg, setSvg] = useState("");
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    const link = `${window.location.origin}/partner/?fridge=${encodeURIComponent(id)}&code=${code}`;
    QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then(setSvg).catch(() => setSvg(""));
  }, [id, code]);
  return (
    <div className="fridge-sticker">
      <iframe ref={frame} title={`${t("stk_open")}: ${name}`} srcDoc={svg && sticker(name, code, svg)} />
      <div>
        <p className="meta">{t("stk_text")}</p>
        {asking ? (
          <div className="rf-confirm">
            <span className="meta">{t("stk_ask")}</span>
            <button className="btn small" onClick={() => { setAsking(false); renew(); }}>{t("stk_new")}</button>
            <button className="btn ghost small" onClick={() => setAsking(false)}>{t("cancel")}</button>
          </div>
        ) : (
          <div className="pd-actions">
            <button className="btn small" disabled={!svg} onClick={() => { frame.current?.contentWindow?.focus(); frame.current?.contentWindow?.print(); }}>{t("stk_print")}</button>
            <button className="btn ghost small" onClick={() => setAsking(true)}>{t("stk_new")}</button>
          </div>
        )}
      </div>
    </div>
  );
}
