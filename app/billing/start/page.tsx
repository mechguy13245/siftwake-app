import { BillingView } from "../billing-view";

export const metadata = { title: "Checkout · Siftwake", robots: { index: false, follow: false } };
export default function Checkout(props: { searchParams: Promise<{ plan?: string }> }) {
  return <BillingView {...props} autoCheckout />;
}
