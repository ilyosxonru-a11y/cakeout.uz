"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { MobileNav } from "./MobileNav";
import { Toast } from "./Telegram";

/** Header and footer around the website's pages. The customer and the bakery app bring their own; on phones so does the home page. */
export function SiteChrome({ children }: { children: ReactNode }) {
  const path = usePathname();
  if (/^\/(app|partner)(\/|$)/.test(path)) return <main className="bare">{children}</main>;
  const home = path === "/";
  return (
    <div className={`site-chrome ${home ? "home" : ""}`}>
      <Header />
      <main className={home ? "bare" : ""}>{children}</main>
      <Footer />
      {!home && <><MobileNav /><Toast /></>}
    </div>
  );
}
