'use client'

import success from './payment-success.module.css'
import { creditDisclosure } from '@/lib/credit-policy'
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
  if (state === 'paid' && (outcome?.period || outcome?.credits)) {
    return (
      <section aria-live="polite" className={success.receipt}>
        <svg className={success.art} viewBox="0 0 540 190" aria-hidden="true">
          <defs>
            <pattern id="dots" width="17" height="17" patternUnits="userSpaceOnUse">
              <circle cx="4" cy="4" r="1.1" fill="#bab4ff" opacity=".45" />
            </pattern>
          </defs>
          <rect width="540" height="190" fill="#231f52" />
          <rect width="540" height="190" fill="url(#dots)" />
          {Array.from({ length: 39 }, (_, i) => {
            const h = 14 + Math.sin(i * 0.48) ** 2 * 70 + Math.sin(i * 1.2) ** 2 * 36
            return (
              <rect
                key={i}
                className={success.signal}
                style={{ animationDelay: i * 18 + 'ms' }}
                x={20 + i * 13}
                y={95 - h / 2}
                width="6"
                height={h}
                rx="3"
                fill={i % 4 === 0 ? '#e4ff80' : '#a29aff'}
              />
            )
          })}
          <g className={success.stamp}>
            <circle
              cx="270"
              cy="95"
              r="68"
              fill="#231f52"
              stroke="#9084ff"
              strokeDasharray="2 5"
              strokeWidth="2"
            />
            <circle cx="270" cy="95" r="53" fill="#dafe80" />
            <path
              className={success.tick}
              pathLength="1"
              d="M246 95l16 16 31-33"
              fill="none"
              stroke="#231f52"
              strokeWidth="8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </svg>
        <div className={success.content}>
          <span className={success.label}>
            {outcome.live ? 'Payment confirmed' : 'Test payment confirmed'}
          </span>
          <h1>{outcome.credits ? `+${outcome.credits.toLocaleString("en-US")} credits added` : BILLING_COPY.paid(plan)}</h1>
          <p>{outcome.credits ? creditDisclosure : 'Open your watchlist, compare customer feedback and build your next research brief.'}</p>
          {outcome.period && (<div className={success.period}>
            <span>Paid through</span>
            <strong>{formatPlanDate(outcome.period.endsAt)}</strong>
          </div>)}
          <Link className={success.action} href={outcome.credits ? '/#pricing' : '/'}>
            {outcome.credits ? 'View balance' : 'Open your studio'} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    )
  }
  if (state === 'review') {
    return (
      <section className={styles.intro} aria-live="polite">
        <h1>Payment under review</h1>
        <p>Please don’t pay again. Contact billing support to check your payment.</p>
        <div className={styles.returnActions}>
          <a className="btn primary" href="mailto:team@helion.agency">Billing support</a>
          <Link className="btn" href="/#pricing">View billing</Link>
        </div>
      </section>
    )
  }
  const isPack = outcome?.planId?.startsWith('credit-')
  const heading =
    state === 'paid'
      ? BILLING_COPY.paid(plan)
      : state === 'inactive'
        ? BILLING_COPY.inactive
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
      {state === 'processing' && <p>{slow ? BILLING_COPY.slow : BILLING_COPY.processingDetail}</p>}
      {state === 'open' && !slow && <p>{BILLING_COPY.checking}</p>}
      <div className={styles.returnActions}>
        {state === 'paid' && (
          <Link className="btn primary" href="/">
            Continue to your studio
          </Link>
        )}
        {(state === 'failed' || (state === 'open' && slow)) && (
          <Link className="btn primary" href={isPack ? '/#pricing' : '/pricing'}>
            {isPack ? 'View balance' : 'Choose a plan'}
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
