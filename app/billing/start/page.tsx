import { redirect } from 'next/navigation'
import { isCreditOffer } from '@/lib/payments/types'
import { CheckoutStart } from '../../../lib/payments/checkout-start'

export const metadata = { title: 'Checkout · Siftwake', robots: { index: false, follow: false } }
export default async function Checkout({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string | string[]; resuming?: string }>
}) {
  const { plan, resuming } = await searchParams
  const selected = typeof plan === 'string' ? plan : ''
  if (isCreditOffer(selected)) redirect('/#pricing')
  return <CheckoutStart key={selected} selected={selected} resuming={resuming === '1'} login="/login" manageHref="/#pricing" />
}
