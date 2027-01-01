import type { Metadata } from "next";
import { BakerApp } from "@/baker/BakerApp";

export const metadata: Metadata = { title: "CakeOut Hamkor", robots: { index: false } };

/** The bakery app: everything is in apps/web/baker. */
export default function Page() {
  return <BakerApp />;
}
