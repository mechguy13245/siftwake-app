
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

/**
 * `interactive` shows live plan state and checkout buttons (the signed-in
 * studio). The public page passes `available` from the server instead, so it
 * makes no browser API requests.
 */
export function Pricing({
  interactive = false,
}: {
  interactive?: boolean
}) {
  return (
    <div className={styles.pricing}>
      {interactive ? (
        <PricingCheckout plans={plans} />
      ) : (
        <>
          <div className={styles.notice}>
            <Info size={16} />
            <div>
              <strong>Monthly subscriptions</strong>
              <p>
                Prices are in USD per month. Payment is completed through secure hosted checkout.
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
