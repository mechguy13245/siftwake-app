import { billingHandlers, withAccount } from '@/lib/server/billing'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const GET = withAccount(billingHandlers.status.GET)
