import { billingHandlers, withAccount } from '@/lib/server/billing'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const POST = withAccount(billingHandlers.portal.POST)
export const DELETE = withAccount(billingHandlers.portal.DELETE)
