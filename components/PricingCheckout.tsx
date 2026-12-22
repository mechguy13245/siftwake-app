'use client'

import { useState } from 'react'
import { CreditPackCards } from "../lib/payments/credit-pack-cards";
import { Info } from 'lucide-react'
import { formatUsd } from '../lib/payments/catalog'
import {
  BILLING_COPY,
  formatPlanDate,
  openBillingPortal,
  useBillingStatus,
} from '../lib/payments/client'
import styles from './Pricing.module.css'

type Offer = {
  key: 'starter' | 'business' | 'enterprise'
  name: string
  priceCents: number
  audience: string
}

/** Live plan state and hosted checkout for the signed-in studio. */
export function PricingCheckout({ plans }: { plans: readonly Offer[] }) {
  const { status, failed } = useBillingStatus()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const current = status?.current ?? null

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
              : 'Monthly subscriptions'}
          </strong>
          <p>
            {problem ||
              (current
                ? `Paid through ${formatPlanDate(current.endsAt)}. ${
                    status?.subscription?.cancelAtPeriodEnd || status?.subscription?.status === 'cancelled' ? 'It won’t renew.' : 'It renews automatically.'
                  }`
                : status?.subscription?.status === 'on_hold'
                  ? 'Your last renewal payment failed. Update your card in Manage billing.'
                  : failed ? BILLING_COPY.error : BILLING_COPY.usdOnly)}
          </p>
          {status?.canManage && (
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
      {status?.signedIn && <p>Credit balance <strong>{(status.creditBalance ?? 0).toLocaleString("en-US")}</strong></p>}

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
            <a className={'btn primary ' + styles.action} href={`/billing/start?plan=${plan.key}`} aria-label={`Get started with ${plan.name}`}>Get started</a>
            {current?.planId === plan.key && <p className={styles.status}>Your current plan</p>}
          </article>
        ))}
      </div>
      {status?.signedIn && current && <CreditPackCards />}
    </>
  )
}
