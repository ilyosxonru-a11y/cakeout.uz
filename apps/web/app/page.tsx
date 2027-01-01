import { CustomerApp } from "@/customer/CustomerApp";

// cakeout.uz: the app's own home page, plus the website-only sections. Change it in apps/web/customer/.
export default function HomePage() {
  return <CustomerApp website />;
}
