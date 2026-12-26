import { ArrowRight } from "lucide-react";
import { PricingCard } from "@/components/ui/pricing-card";
import { PricingSection } from "@/components/ui/pricing-section";
import { formatUsd } from "@/lib/payments/catalog";
import type { plans } from "@/lib/plans";
import styles from "./Pricing.module.css";

export function SubscriptionCards({
  offers,
  currentPlan,
}: {
  offers: readonly (typeof plans)[number][];
  currentPlan?: string;
}) {
  return (
    <PricingSection>
      {offers.map((plan) => (
        <PricingCard
          key={plan.key}
          heading="h2"
          name={plan.name}
          price={formatUsd(plan.priceCents)}
          period="USD / month"
          description={plan.audience}
          badge={plan.key === "business" ? "Recommended" : undefined}
          action={currentPlan === plan.key ? <span className={styles.status}>Your current plan</span> : (
            <a className={`btn ${plan.key === "business" ? "primary " : ""}${styles.action}`}
              href={`/billing/start?plan=${plan.key}`} aria-label={`Get started with ${plan.name}`}>
              Get started <ArrowRight size={15} aria-hidden="true" />
            </a>
          )}
        />
      ))}
    </PricingSection>
  );
}
