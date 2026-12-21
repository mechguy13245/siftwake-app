'use client'

import Link from 'next/link'
import { BILLING_COPY, formatPlanDate, useCheckoutReturn } from '../lib/payments/client'
import styles from './Pricing.module.css'

export function CheckoutReturn({
  checkoutId,
  gatewayStatus,
}: {
  checkoutId: string | null
  gatewayStatus: string | null
}) {
  const { state, outcome, slow, retry } = useCheckoutReturn(checkoutId, gatewayStatus)
  const plan = outcome?.planName ?? 'new'
  const heading =
    state === 'paid'
      ? BILLING_COPY.paid(plan)
      : state === 'inactive' ? BILLING_COPY.inactive
      : state === 'processing'
        ? BILLING_COPY.processing
        : state === 'failed'
          ? BILLING_COPY.failed
          : state === 'open'
            ? BILLING_COPY.open
            : state === 'signed_out'
              ? BILLING_COPY.signedOut
              : state === 'missing'
                ? BILLING_COPY.missing
                : state === 'error'
                  ? BILLING_COPY.error
                  : BILLING_COPY.checking
  return (
    <section className={styles.intro} aria-live="polite">
      <h1>{heading}</h1>
      {state === 'paid' && outcome?.period && (
        <p>Your paid period ends on {formatPlanDate(outcome.period.endsAt)}.</p>
      )}
      {state === 'processing' && <p>{slow ? BILLING_COPY.slow : BILLING_COPY.processingDetail}</p>}
      {state === 'open' && !slow && <p>{BILLING_COPY.checking}</p>}
      <div className={styles.returnActions}>
        {state === 'paid' && (
          <Link className="btn primary" href="/">
            Continue to your studio
          </Link>
        )}
        {(state === 'failed' || (state === 'open' && slow)) && (
          <Link className="btn primary" href="/pricing">
            Choose a plan
          </Link>
        )}
        {state === 'signed_out' && (
          <Link className="btn primary" href="/login">
            Sign in
          </Link>
        )}
        {(slow || state === 'error') && (
          <button className="btn" onClick={retry}>
            Check again
          </button>
        )}
        {state !== 'paid' && (
          <Link className="btn" href="/">
            Back to Siftwake
          </Link>
        )}
      </div>
    </section>
  )
}
