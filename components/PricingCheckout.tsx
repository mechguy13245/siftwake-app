'use client'

import { useState } from 'react'
import { creditDisclosure } from '@/lib/credit-policy'
import type { BillingPreview } from './useBillingPreview'
import { Coins, Info } from 'lucide-react'
import { CreditPacks } from './CreditPacks'
import { SubscriptionCards } from './SubscriptionCards'
import type { plans as catalogPlans } from '@/lib/plans'
import {
  BILLING_COPY,
  formatPlanDate,
  openBillingPortal,
  useBillingStatus,
} from '../lib/payments/client'
import styles from './Pricing.module.css'

/** Live plan state and hosted checkout for the signed-in studio. */
export function PricingCheckout({ plans, preview }: { plans: readonly (typeof catalogPlans)[number][]; preview?: BillingPreview }) {
  const { status, failed, refresh } = useBillingStatus()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const current = status ? status.current : preview?.current
  const balance = status ? status.creditBalance : preview?.creditBalance

  async function go(action: () => Promise<{ message: string } | null>) {
    if (busy) return
    setBusy(true)
    setProblem('')
    try {
      const failure = await action()
      if (failure) setProblem(failure.message)
    } finally {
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
                    !status?.subscription ? '' : status.subscription.cancelAtPeriodEnd || status.subscription.status === 'cancelled' ? 'It won’t renew.' : 'It renews automatically.'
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
      {failed && <button type="button" className="btn" onClick={refresh}>Retry billing details</button>}
      {(status ? status.signedIn : !!preview) && typeof balance === 'number' && (
        <section className={styles.creditSummary} aria-label="Credit balance">
          <Coins size={22} aria-hidden="true" />
          <div>
            <strong>{balance.toLocaleString('en-US')} {balance === 1 ? 'credit' : 'credits'}</strong>
            <p id="credit-disclosure">{creditDisclosure}</p>
          </div>
          <a className="btn" href="/pricing#credit-terms">Credit terms</a>
        </section>
      )}
      {current && typeof balance === 'number' && (
        <CreditPacks balance={balance} available={status?.creditPackIds ?? []} />
      )}
      {current && <p>Switching starts a new month at full price. Your old plan ends after payment. No prorated refund.</p>}
      <SubscriptionCards offers={plans} currentPlan={current?.planId} />
    </>
  )
}
