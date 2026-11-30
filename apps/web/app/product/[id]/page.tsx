import { staticProductIds } from "@/lib/data";
import { ProductView } from "./ProductView";

export const dynamicParams = false;

export function generateStaticParams() {
  return staticProductIds().map((id) => ({ id }));
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProductView id={id} />;
}
