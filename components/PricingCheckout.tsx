'use client'

import { useState } from 'react'
import { CreditPackCards } from "../lib/payments/credit-pack-cards";
import { Info } from 'lucide-react'
import { PricingTab } from '@/components/ui/pricing-tab'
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
export function PricingCheckout({ plans }: { plans: readonly (typeof catalogPlans)[number][] }) {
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

      <PricingTab
        plans={<SubscriptionCards offers={plans} currentPlan={current?.planId} />}
        credits={status?.signedIn && current ? <CreditPackCards /> : undefined}
      />
    </>
  )
}
