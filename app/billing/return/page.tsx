import Link from 'next/link'
import { CheckoutReturn } from '../../../components/CheckoutReturn'
import styles from '../../../components/Pricing.module.css'

export const metadata = { title: 'Your plan · Siftwake', robots: { index: false, follow: false } }

/** Customers land here from the hosted checkout. The plan turns on once the payment is confirmed. */
export default async function BillingReturn({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const query = await searchParams
  const value = (key: string) => (typeof query[key] === 'string' ? (query[key] as string) : null)
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <a href="https://siftwake.vercel.app/" aria-label="Siftwake home">
          <img src="/brand/lockup.svg" width="142" height="28" alt="Siftwake" />
        </a>
        <Link className="btn" href="/">
          Open studio
        </Link>
      </header>
      <main>
        <CheckoutReturn key={value("checkout")} checkoutId={value('checkout')} gatewayStatus={value('status')} />
      </main>
    </div>
  )
}
