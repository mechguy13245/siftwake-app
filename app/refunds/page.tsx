import Link from 'next/link'
import { PublicPage } from '@/components/PublicPage'

export const metadata = { title: 'Refunds and cancellation · Siftwake' }

export default function Refunds() {
  return (
    <PublicPage title="Refunds and cancellation">
      <h2>Cancel future renewals</h2>
      <p>Sign in, open Pricing in the studio and choose Manage billing to cancel renewal. Cancel before the next billing date to avoid another renewal. Your current paid period runs until the date shown in billing.</p>
      <h2>Request a refund or report a billing issue</h2>
      <p>Email <a href="mailto:team@helion.agency?subject=Siftwake%20billing%20help">team@helion.agency</a> from the email used at checkout. Include the receipt or transaction reference and explain what happened. Contact us about duplicate charges, missing access, or an existing credit balance. Keep card details and passwords private.</p>
      <p>We review each request using the terms at checkout and applicable law. Approved refunds are processed through the payment provider. See <Link href="/pricing#credit-terms">credit terms</Link> for the status of credit purchases.</p>
    </PublicPage>
  )
}
