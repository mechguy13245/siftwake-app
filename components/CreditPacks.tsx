import { Coins } from 'lucide-react'
import { CREDIT_PACKS, formatUsd } from '@/lib/payments/catalog'
import { PurchaseButton, PurchaseOptions } from './Purchase'
import css from './PaymentOptions.module.css'

export function CreditPacks({ balance, available }: { balance: number; available: readonly string[] }) {
  return (
    <section className={css.offers} aria-labelledby="pack-title">
      <h2 id="pack-title">Buy credits</h2>
      <p>One-time payments in USD. Tax may apply.</p>
      {available.length === 0 && <p role="status">Checkout is temporarily unavailable.</p>}
      <PurchaseOptions>
        {CREDIT_PACKS.map(pack => {
          const price = formatUsd(pack.displayPriceCents ?? pack.priceCents)
          const label = pack.displayPriceCents ? 'Buy now' : `Buy for ${price}`
          return (
            <article key={pack.id} className={css.row} aria-label={pack.name}>
              <Coins size={28} aria-hidden="true" className={css.symbol} />
              <div className={css.info}>
                <strong>{pack.name}</strong>
                <span>{(balance + pack.credits).toLocaleString('en-US')} credits after purchase</span>
                {pack.displayPriceCents && (
                  <span>{price} USD · Pay {formatUsd(pack.priceCents)} at checkout before tax</span>
                )}
              </div>
              {available.includes(pack.id) ? (
                <PurchaseButton offer={pack.id} label={`${label}, ${pack.name}`} className={css.buy} description="credit-disclosure">
                  {label}
                </PurchaseButton>
              ) : (
                <div className={css.info}>
                  {!pack.displayPriceCents && <strong>{price} USD</strong>}
                  <span>Unavailable</span>
                </div>
              )}
            </article>
          )
        })}
      </PurchaseOptions>
    </section>
  )
}
