import { BillingView } from "./billing-view";

export const metadata = { title: "Billing · Siftwake", robots: { index: false, follow: false } };
export default function Billing(props: { searchParams: Promise<{ plan?: string }> }) {
  return <BillingView {...props} />;
}
