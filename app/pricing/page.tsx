import Link from 'next/link'
import { Pricing } from '../../components/Pricing'
import styles from '../../components/Pricing.module.css'

export const metadata = {
  title: 'Pricing · Siftwake',
  description:
    'Planned Siftwake subscriptions: Starter $99, Business $499 and Enterprise $999 per month. Checkout is not available yet.',
}

export default function PricingPage() {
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
        <Pricing />
      </main>
    </div>
  )
}
