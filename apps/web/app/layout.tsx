import type { Metadata, Viewport } from "next";
import "./globals.css";
import { StoreProvider } from "@/lib/store";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = {
  title: "CakeOut — tortlar, shirinliklar, pechenyelar",
  description: "Tortlar, shirinliklar va qo'lda pishirilgan pechenyelar — yaqiningizdagi punktdan olib keting.",
};

export const viewport: Viewport = { themeColor: "#fff8f2", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="uz">
      <body>
        <StoreProvider>
          <Header />
          <main>{children}</main>
          <Footer />
        </StoreProvider>
      </body>
    </html>
  );
}
