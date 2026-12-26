import Link from 'next/link'
import styles from './Pricing.module.css'

export function PublicResources() {
  return (
    <nav aria-label="Public product information" className={styles.publicResources}>
      <Link href="/sample-brief">Sample brief</Link>
      <Link href="/pricing">Pricing and credit terms</Link>
      <Link href="/terms">Terms and acceptable use</Link>
      <Link href="/privacy">Privacy</Link>
      <Link href="/refunds">Refunds and cancellation</Link>
      <a href="mailto:team@helion.agency">Contact support</a>
    </nav>
  )
}
