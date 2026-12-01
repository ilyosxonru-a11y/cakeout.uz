"use client";

// Live mode: show catalog-based content only once the real catalog has arrived. While loading → a skeleton;
// if the server can't be reached → an honest error with "Try again" — never the bundled sample catalog.
import type { ReactNode } from "react";
import { useStore } from "@/lib/store";
import { Icon } from "./Icon";

const SKELETONS = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8"];

export function CatalogGate({ children, rows = 1 }: { children: ReactNode; rows?: number }) {
  const { t, catalogStatus, retryCatalog } = useStore();
  if (catalogStatus === "ready" || catalogStatus === "demo") return <>{children}</>;
  if (catalogStatus === "error") {
    return (
      <div className="empty catalog-error" role="alert">
        <div className="empty-ico"><Icon name="clock" size={32} /></div>
        <p>{t("catalog_error")}</p>
        <button className="btn" onClick={retryCatalog}>{t("try_again")}</button>
      </div>
    );
  }
  return (
    <div className="skeleton-grid" role="status" aria-busy="true" aria-label={t("loading")}>
      {SKELETONS.slice(0, 4 * rows).map((k) => <div key={k} className="skeleton-card" />)}
    </div>
  );
}
