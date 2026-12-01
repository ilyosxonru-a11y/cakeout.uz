"use client";

import Link from "next/link";
import { useStore } from "@/lib/store";
import { Photo } from "@/components/ProductCard";
import { Icon, type IconName } from "@/components/Icon";
import { SignIn, TgLink } from "@/components/Telegram";
import { PartnerDashboard } from "@/components/PartnerDashboard";
import { apiEnabled } from "@/lib/api";

const BENEFITS: { icon: IconName; n: 1 | 2 | 3 | 4 }[] = [
  { icon: "send", n: 1 },
  { icon: "chef", n: 2 },
  { icon: "shield", n: 3 },
  { icon: "map", n: 4 },
];

/** Partners (bakers) landing. Sign-in uses Telegram; the partner dashboard arrives with the Phase 1 backend. */
export default function Providers() {
  const { t, user } = useStore();
  return (
    <div className="container">
      <div className="prov-hero">
        <div>
          <div className="eyebrow">{t("prov_eyebrow")}</div>
          <h1>{t("prov_title")}</h1>
          <p className="hero-lead">{t("prov_lead")}</p>
          <div className="actions">
            <SignIn big label={t("prov_login")} />
            <TgLink target="group" className="btn ghost">{t("prov_apply")} <Icon name="arrow" size={18} /></TgLink>
            {apiEnabled && <Link href="/partner/" className="btn ghost">{t("pa_title")} <Icon name="arrow" size={18} /></Link>}
          </div>
          {user && !apiEnabled && (
            <div className="signed-note"><Icon name="check" size={18} />{t("prov_signed", { name: user.first_name })}</div>
          )}
        </div>
        <div className="prov-photo">
          <Photo id="1773578212047-f8f2051f0ff8" alt="" w={720} h={576} priority />
        </div>
      </div>

      {apiEnabled && user && (
        <section id="dashboard">
          <div className="section-head"><h2>{t("pd_title")}</h2></div>
          <PartnerDashboard />
        </section>
      )}

      <section>
        <div className="benefits">
          {BENEFITS.map((b) => (
            <div className="benefit" key={b.n}>
              <div className="step-icon"><Icon name={b.icon} size={24} /></div>
              <h3>{t(`prov_b${b.n}_t`)}</h3>
              <p>{t(`prov_b${b.n}_d`)}</p>
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="section-head"><h2>{t("prov_steps_t")}</h2></div>
        <div className="prov-steps">
          <div className="prov-step">{t("prov_s1")}</div>
          <div className="prov-step">{t("prov_s2")}</div>
          <div className="prov-step">{t("prov_s3")}</div>
        </div>
      </section>
    </div>
  );
}
