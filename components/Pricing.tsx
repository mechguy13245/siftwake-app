import { Check, Info } from 'lucide-react'
import styles from './Pricing.module.css'

// Keep the public landing page's #pricing section aligned with this catalogue.
const plans = [
  { name: 'Starter', price: 99, audience: 'For a founder exploring the next product decision.' },
  { name: 'Business', price: 499, audience: 'For a product team building an ongoing research practice.' },
  { name: 'Enterprise', price: 999, audience: 'For an app studio coordinating research across products.' },
] as const
const tools = [
  'Competitor watchlists and authorized evidence imports',
  'Feedback themes linked to their original records',
  'Decision briefs, reviewer approval and permitted exports',
  'Experiments and recorded outcomes',
] as const

export function Pricing() {
  return (
    <div className={styles.pricing}>
      <div className={styles.notice}>
        <Info size={16} />
        <div>
          <strong>Planned subscriptions</strong>
          <p>
            Prices are in USD per month. Checkout is not available yet. You can create a studio account with
            Google. Viewing a plan does not start a subscription or change your access.
          </p>
        </div>
      </div>
      <div className={styles.grid}>
        {plans.map((plan) => (
          <article key={plan.name} className={styles.card} aria-label={plan.name + ' plan'}>
            <div>
              <p className={styles.label}>Monthly subscription</p>
              <h2>{plan.name}</h2>
            </div>
            <p className={styles.price}>
              <strong>${plan.price}</strong>
              <span>USD / month</span>
            </p>
            <p className={styles.audience}>{plan.audience}</p>
            <p className={styles.status}>Coming soon · Checkout unavailable</p>
          </article>
        ))}
      </div>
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
