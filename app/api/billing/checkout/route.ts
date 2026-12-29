import type { NextRequest } from 'next/server'
import { creditSalesPaused } from '@/lib/credit-policy'
import { isCreditOffer } from '@/lib/payments/types'
import { billingHandlers, withAccount } from '@/lib/server/billing'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** POST starts a hosted checkout; GET is polled by the return page. */
const startCheckout = withAccount(billingHandlers.checkout.POST)

export async function POST(request: NextRequest) {
  const body: unknown = await request.clone().json().catch(() => null)
  if (
    body && typeof body === 'object' && 'planId' in body &&
    typeof body.planId === 'string' && isCreditOffer(body.planId)
  ) {
    return Response.json(
      { error: creditSalesPaused, code: 'credit_sales_paused' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } },
    )
  }
  return startCheckout(request)
}
export const GET = withAccount(billingHandlers.checkout.GET)
