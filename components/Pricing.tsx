
import type { BillingPreview } from './useBillingPreview'
import { Check, Info } from 'lucide-react'
import { SubscriptionCards } from './SubscriptionCards'
import { plans } from '../lib/plans'
import { PricingCheckout } from './PricingCheckout'
import styles from './Pricing.module.css'
const tools = [
  'Competitor watchlists and authorized evidence imports',
  'Feedback themes linked to their original records',
  'Decision briefs, reviewer approval and permitted exports',
  'Experiments and recorded outcomes',
] as const

/** Public pricing renders the catalog without a private account request. */
export function Pricing({ interactive = false, preview }: {
  interactive?: boolean
  preview?: BillingPreview
}) {
  return (
    <div className={styles.pricing}>
      {interactive ? (
        <PricingCheckout plans={plans} preview={preview} />
      ) : (
        <>
          <div className={styles.notice}>
            <Info size={16} />
            <div>
              <strong>Monthly subscriptions</strong>
              <p>
                Prices are in USD. Plans renew monthly until you cancel. Tax may apply.
              </p>
            </div>
          </div>
          <SubscriptionCards offers={plans} />
        </>
      )}
      <section className={styles.features} aria-labelledby="pricing-workflow">
        <div>
          <h2 id="pricing-workflow">Explore the research workflow today</h2>
          <p>
            Existing source permissions and workspace limits apply to all plans.
          </p>
          <a className="btn" href="https://www.siftwake.org/#brief">
            Explore the sample brief
          </a>
        </div>
        <ul>
          {tools.map((tool) => (
            <li key={tool}>
              <span className={styles.check}>
                <Check size={13} />
              </span>
              {tool}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
