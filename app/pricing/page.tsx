import Link from 'next/link'
import { Pricing } from '../../components/Pricing'
import styles from '../../components/Pricing.module.css'
import { billing } from '../../lib/server/billing'

// Checkout availability is read on the server, so the public page makes no
// browser API requests and needs no studio session.
export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Pricing · Siftwake',
  description:
    'Siftwake subscriptions: Starter $99, Business $499 and Enterprise $999 per month, in US dollars.',
}

export default async function PricingPage() {
  const available = await billing().then(
    (service) => service.checkoutAvailable,
    () => false,
  )
  return (
    <div className={styles.page}>
      <a className="skip-link" href="#pricing-content">
        Skip to content
      </a>
      <header className={styles.header}>
        <a href="https://siftwake.vercel.app/" aria-label="Siftwake home">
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
        <Pricing available={available} />
      </main>
    </div>
  )
}
