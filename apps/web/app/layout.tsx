import type { Metadata, Viewport } from "next";
import { Inter, Lora, Onest } from "next/font/google";
import "./globals.css";
import { StoreProvider } from "@/lib/store";
import { SiteChrome } from "@/components/SiteChrome";

// Onest is the brand font; Inter and Lora can be chosen in Admin → App design (loaded only then).
// All cover Latin, Russian and Uzbek Cyrillic (ў ғ қ ҳ). Self-hosted at build time.
const onest = Onest({ subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext"], variable: "--font-onest", display: "swap" });
const inter = Inter({ preload: false, subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext"], variable: "--font-inter", display: "swap" });
const lora = Lora({ preload: false, subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext"], variable: "--font-lora", display: "swap", style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: "CakeOut — tortlar, shirinliklar, pechenyelar",
  description: "Tortlar, shirinliklar va qo'lda pishirilgan pechenyelar — yaqiningizdagi punktdan olib keting.",
};

export const viewport: Viewport = { themeColor: "#b8234a", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="uz" className={`${onest.variable} ${inter.variable} ${lora.variable}`}>
      <head>
        <link rel="preconnect" href="https://images.unsplash.com" />
        <link rel="preconnect" href="https://tile.openstreetmap.org" />
      </head>
      <body>
        <StoreProvider>
          <SiteChrome>{children}</SiteChrome>
        </StoreProvider>
      </body>
    </html>
  );
}
