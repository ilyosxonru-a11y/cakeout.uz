import type { Metadata, Viewport } from "next";
import { Inter, Lora } from "next/font/google";
import "./globals.css";
import { StoreProvider } from "@/lib/store";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { MobileNav } from "@/components/MobileNav";
import { Toast } from "@/components/Telegram";

// Both fonts cover Latin, Russian and Uzbek Cyrillic (ў ғ қ ҳ). Self-hosted at build time.
const inter = Inter({ subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext"], variable: "--font-inter", display: "swap" });
const lora = Lora({ subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext"], variable: "--font-lora", display: "swap", style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: "CakeOut — tortlar, shirinliklar, pechenyelar",
  description: "Tortlar, shirinliklar va qo'lda pishirilgan pechenyelar — yaqiningizdagi punktdan olib keting.",
};

export const viewport: Viewport = { themeColor: "#fbf6ef", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="uz" className={`${inter.variable} ${lora.variable}`}>
      <head>
        <link rel="preconnect" href="https://images.unsplash.com" />
        <link rel="preconnect" href="https://tile.openstreetmap.org" />
      </head>
      <body>
        <StoreProvider>
          <Header />
          <main>{children}</main>
          <Footer />
          <MobileNav />
          <Toast />
        </StoreProvider>
      </body>
    </html>
  );
}
