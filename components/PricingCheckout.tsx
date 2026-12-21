'use client'

import { useState } from 'react'
import { Info } from 'lucide-react'
import { formatUsd } from '../lib/payments/catalog'
import {
  BILLING_COPY,
  formatPlanDate,
  openBillingPortal,
  startCheckout,
  useBillingStatus,
} from '../lib/payments/client'
import styles from './Pricing.module.css'

type Offer = {
  key: 'starter' | 'business' | 'enterprise'
  name: string
  priceCents: number
  audience: string
}

const HOLDS_PLAN = ['active', 'on_hold', 'past_due', 'paused']

/** Live plan state and hosted checkout for the signed-in studio. */
export function PricingCheckout({ plans }: { plans: readonly Offer[] }) {
  const { status, failed } = useBillingStatus()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const available = !!status?.checkoutAvailable
  const current = status?.current ?? null
  const holdsPlan = !!current || HOLDS_PLAN.includes(status?.subscription?.status ?? '')

  async function go(action: () => Promise<{ message: string } | null>) {
    if (busy) return
    setBusy(true)
    setProblem('')
    const failure = await action()
    if (failure) {
      setProblem(failure.message)
      setBusy(false)
    }
  }

  return (
    <>
      <div className={styles.notice} role={problem ? 'alert' : undefined}>
        <Info size={16} />
        <div>
          <strong>
            {current
              ? `Your ${current.planName} plan is active`
              : available
                ? 'Monthly subscriptions'
                : 'Planned subscriptions'}
          </strong>
          <p>
            {problem ||
              (current
                ? `Paid through ${formatPlanDate(current.endsAt)}. ${
                    status?.subscription?.cancelAtPeriodEnd || status?.subscription?.status === 'cancelled' ? 'It won’t renew.' : 'It renews automatically.'
                  }`
                : status?.subscription?.status === 'on_hold'
                  ? 'Your last renewal payment failed. Update your card in Manage billing.'
                  : available
                    ? BILLING_COPY.usdOnly + (status?.live ? '' : ' ' + BILLING_COPY.testMode)
                    : failed
                      ? BILLING_COPY.error
                      : BILLING_COPY.unavailable)}
          </p>
          {available && status?.canManage && (
            <button
              className={'btn ' + styles.action}
              disabled={busy}
              onClick={() => void go(openBillingPortal)}
            >
              Manage billing
            </button>
          )}
        </div>
      </div>
      <div className={styles.grid}>
        {plans.map((plan) => (
          <article key={plan.key} className={styles.card} aria-label={plan.name + ' plan'}>
            <div>
              <p className={styles.label}>Monthly subscription</p>
              <h2>{plan.name}</h2>
            </div>
            <p className={styles.price}>
              <strong>{formatUsd(plan.priceCents)}</strong>
              <span>USD / month</span>
            </p>
            <p className={styles.audience}>{plan.audience}</p>
            {current?.planId === plan.key ? (
              <p className={styles.status}>Your current plan</p>
            ) : available && status?.signedIn && !holdsPlan ? (
              <button
                className={'btn primary ' + styles.action}
                disabled={busy}
                onClick={() => void go(() => startCheckout(plan.key))}
              >
                Subscribe to {plan.name}
              </button>
            ) : available && status && !status.signedIn ? (
              <a className={'btn ' + styles.action} href="/login">
                Sign in to subscribe
              </a>
            ) : available ? null : (
              <p className={styles.status}>Coming soon · Checkout unavailable</p>
            )}
          </article>
        ))}
      </div>
    </>
  )
}
