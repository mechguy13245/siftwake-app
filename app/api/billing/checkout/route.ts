import { billingHandlers, withAccount } from '@/lib/server/billing'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** POST starts a hosted checkout; GET is polled by the return page. */
export const POST = withAccount(billingHandlers.checkout.POST)
export const GET = withAccount(billingHandlers.checkout.GET)
