"use client";

import { useStore } from "@/lib/store";

export function Footer() {
  const { t } = useStore();
  return (
    <footer className="footer">
      <div className="container">
        <span>© {new Date().getFullYear()} CakeOut · {t("footer")}</span>
        <span>Telegram · Instagram</span>
      </div>
    </footer>
  );
}
