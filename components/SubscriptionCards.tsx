import { PurchaseButton, PurchaseOptions } from "./Purchase";
import { formatUsd } from "@/lib/payments/catalog";
import type { plans } from "@/lib/plans";
import css from "./PaymentOptions.module.css";

export function SubscriptionCards({
  offers,
  currentPlan,
}: {
  offers: readonly (typeof plans)[number][];
  currentPlan?: string;
}) {
  return (
    <section aria-label="Monthly plans" className={css.offers}>
      <PurchaseOptions>
        {offers.map(plan => (
          <article key={plan.key} className={css.row} aria-label={plan.name + " plan"}>
            <div className={css.info}>
              <strong>{plan.name}{plan.key === "business" && <span className={css.recommended}>Recommended</span>}</strong>
              <span>{plan.audience}</span>
            </div>
            <div className={css.price}><strong>{formatUsd(plan.priceCents)}</strong><span>USD / month</span></div>
            {currentPlan === plan.key ? <span className={css.current}>Current plan</span> : !currentPlan && (
              <PurchaseButton offer={plan.key} label={`Choose ${plan.name}`} className={css.buy}>
                Choose {plan.name}
              </PurchaseButton>
            )}
          </article>
        ))}
      </PurchaseOptions>
    </section>
  );
}
