import { Coins } from 'lucide-react'
import { CREDIT_PACKS, formatUsd } from '@/lib/payments/catalog'
import { PurchaseButton, PurchaseOptions } from './Purchase'
import css from './PaymentOptions.module.css'

export function CreditPacks({ balance, unavailable }: { balance: number; unavailable: boolean }) {
  return (
    <section className={css.offers} aria-labelledby="pack-title">
      <h2 id="pack-title">Buy credits</h2>
      <p>One-time payments in USD. Tax may apply.</p>
      {unavailable && <p role="status">Checkout is temporarily unavailable. Your balance is unchanged.</p>}
      <PurchaseOptions>
        {CREDIT_PACKS.map(pack => {
          const price = formatUsd(pack.priceCents)
          return (
            <article key={pack.id} className={css.row} aria-label={pack.name}>
              <Coins size={28} aria-hidden="true" className={css.symbol} />
              <div className={css.info}>
                <strong>{pack.name}</strong>
                <span>{(balance + pack.credits).toLocaleString('en-US')} credits after purchase</span>
              </div>
              {unavailable ? <span className={css.price}>{price}</span> : (
                <PurchaseButton offer={pack.id} label={`Buy for ${price}, ${pack.name}`} className={css.buy} description="credit-disclosure">
                  Buy for {price}
                </PurchaseButton>
              )}
            </article>
          )
        })}
      </PurchaseOptions>
    </section>
  )
}
