import { redirect } from 'next/navigation'
import { CREDIT_PACKS } from '@/lib/payments/catalog'
import { CheckoutStart } from '../../../lib/payments/checkout-start'

export const metadata = { title: 'Checkout · Siftwake', robots: { index: false, follow: false } }
export default async function Checkout({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string | string[]; resuming?: string }>
}) {
  const { plan, resuming } = await searchParams
  const selected = typeof plan === 'string' ? plan : ''
  if (CREDIT_PACKS.some((pack) => pack.id === selected)) redirect('/pricing#credit-terms')
  return <CheckoutStart key={selected} selected={selected} resuming={resuming === '1'} login="/login" />
}
