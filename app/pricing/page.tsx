import Link from 'next/link'
import { PublicResources } from '@/components/PublicResources'
import { CREDIT_PACKS, formatUsd } from '@/lib/payments/catalog'
import { creditDisclosure } from '@/lib/credit-policy'
import { Pricing } from '../../components/Pricing'
import styles from '../../components/Pricing.module.css'
export const metadata = {
  title: 'Pricing · Siftwake',
  description:
    'Siftwake subscriptions: Starter $99, Business $499 and Enterprise $999 per month, in US dollars.',
}

export default function PricingPage() {
  return (
    <div className={styles.page}>
      <a className="skip-link" href="#pricing-content">
        Skip to content
      </a>
      <header className={styles.header}>
        <a href="https://www.siftwake.org/" aria-label="Siftwake home">
          {/* A small static SVG shared with the landing page. */}
          <img src="/brand/lockup.svg" width="142" height="28" alt="Siftwake" />
        </a>
        <Link className="btn" href="/">
          Open studio
        </Link>
      </header>
      <main id="pricing-content" tabIndex={-1}>
        <div className={styles.intro}>
          <h1>Pricing</h1>
          <p>Monthly plans for founders, product teams and app studios.</p>
        </div>
        <Pricing />
        <section id="credit-terms" className={styles.publicContent} aria-labelledby="credit-title">
          <h2 id="credit-title">Credit terms</h2>
          <p><strong>{creditDisclosure}</strong></p>
          <p>Only active paid subscribers can buy packs in the studio. Each purchase is a one-time payment in USD. Tax may apply.</p>
          <ul aria-label="One-time credit packs">
            {CREDIT_PACKS.map(pack => (
              <li key={pack.id}>
                {pack.name} for {formatUsd(pack.displayPriceCents ?? pack.priceCents)} USD
                {pack.displayPriceCents && ` (${formatUsd(pack.priceCents)} at checkout before tax)`}
              </li>
            ))}
          </ul>
          <p>After payment is confirmed, check your balance under Pricing. For help with a purchase, see <Link href="/refunds">refunds and cancellation</Link>.</p>
        </section>
      </main>
      <PublicResources />
    </div>
  )
}
