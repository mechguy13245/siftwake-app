import { Check, Info } from 'lucide-react'
import { formatUsd } from '../lib/payments/catalog'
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
  available = false,
}: {
  interactive?: boolean
  available?: boolean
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
                {available
                  ? 'Prices are in USD per month. Subscribe from your studio; payment happens on a secure hosted checkout.'
                  : 'Prices are in USD per month. Checkout is not available yet. You can create a studio account with Google. Viewing a plan does not start a subscription or change your access.'}
              </p>
            </div>
          </div>
          <div className={styles.grid}>
            {plans.map((plan) => (
              <article key={plan.key} className={styles.card} aria-label={plan.name + ' plan'}>
                <div>
                  <p className={styles.label}>Monthly subscription</p>
                  <h2>{plan.name}</h2>
                </div>
                <p className={styles.price}>
                  <strong>{formatUsd(plan.priceCents)}</strong>
                  <span>USD / month</span>
                </p>
                <p className={styles.audience}>{plan.audience}</p>
                {available ? (
                  <a className={'btn primary ' + styles.action} href="/#pricing">
                    Subscribe in the studio
                  </a>
                ) : (
                  <p className={styles.status}>Coming soon · Checkout unavailable</p>
                )}
              </article>
            ))}
          </div>
        </>
      )}
      <section className={styles.features} aria-labelledby="pricing-workflow">
        <div>
          <h2 id="pricing-workflow">Explore the research workflow today</h2>
          <p>
            The current studio supports these tools. Plan-specific allowances will be published before
            checkout opens. Existing source permissions and workspace limits still apply.
          </p>
          <a className="btn" href="https://siftwake.vercel.app/#brief">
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
