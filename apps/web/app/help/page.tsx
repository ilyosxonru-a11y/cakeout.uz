"use client";

// Customer help: how to order, collect from the fridge, and what happens when something goes wrong.
// Every statement here describes what the system does today — keep it in step with docs/PILOT.md.
import Link from "next/link";
import { useStore } from "@/lib/store";
import { TelegramLogo, TgLink } from "@/components/Telegram";
import type { Key } from "@/lib/i18n";

const STEPS: Key[] = ["hp_s1", "hp_s2", "hp_s3", "hp_s4", "hp_s5"];
const QA: [Key, Key][] = [["hp_q_door", "hp_a_door"], ["hp_q_code", "hp_a_code"], ["hp_q_late", "hp_a_late"], ["hp_q_bad", "hp_a_bad"], ["hp_q_cancel", "hp_a_cancel"], ["hp_q_refund", "hp_a_refund"]];

export default function HelpPage() {
  const { t } = useStore();
  return (
    <div className="container help-page">
      <div className="page-head"><h1>{t("hp_title")}</h1></div>
      <ol className="help-steps">{STEPS.map((k) => <li key={k}>{t(k)}</li>)}</ol>
      <h2>{t("hp_problems")}</h2>
      {QA.map(([q, a]) => <details key={q}><summary>{t(q)}</summary><p>{t(a)}</p></details>)}
      <div className="actions">
        <TgLink target="group" className="btn tg"><TelegramLogo size={18} /> {t("hp_write")}</TgLink>
        <Link href="/orders/" className="btn ghost">{t("my_orders")}</Link>
      </div>
    </div>
  );
}
