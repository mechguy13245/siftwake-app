import { NextResponse, type NextRequest } from 'next/server'
import {
  BILLING_ENV,
  BillingError,
  billingRoutes,
  billingStorage,
  gatewaysFromEnv,
  definePlans,
  MemoryBillingStore,
  PostgresBillingStore,
  postgresJsClient,
  type BillingLog,
  BillingService,
  type BillingUser,
} from '../payments'
import { accountClient, accountOrigin, hasAccountCookie } from './account-auth'
import { authenticate, loopback, SIFTWAKE_APP_ORIGIN } from './auth'

// Siftwake's wiring of the shared payments core (lib/payments). Billing rows
// live in the siftwake schema of the shared Supabase database under the
// siftwake_billing role, separate from workspace storage.

export const SIFTWAKE_PLANS = definePlans({
  starter: 'starter',
  business: 'business',
  enterprise: 'enterprise',
})

const log: BillingLog = (level, message, details) =>
  console[level === 'info' ? 'log' : level](`[siftwake billing] ${message}`, details ?? {})

const state = globalThis as typeof globalThis & {
  siftwakeBilling?: Promise<BillingService>
  siftwakeBillingMemory?: MemoryBillingStore
}

async function build(): Promise<BillingService> {
  const storage = billingStorage()
  if (storage === 'unavailable') {
    throw new BillingError(503, 'billing_unavailable', 'Checkout is not available yet. No payment was taken.')
  }
  let store
  if (storage === 'memory') {
    // Local runs only; billing rows reset when the server restarts.
    store = state.siftwakeBillingMemory ??= new MemoryBillingStore()
  } else {
    const { default: postgres } = await import('postgres')
    const url = process.env[BILLING_ENV.database]!
    const host = new URL(url).hostname.replace(/^\[|\]$/g, '')
    const sql = postgres(url, {
      max: 2,
      prepare: false,
      idle_timeout: 15,
      connect_timeout: 10,
      // A local rehearsal database has no TLS; the shared Supabase database always does.
      ssl: ['localhost', '127.0.0.1', '::1'].includes(host) ? false : {
        rejectUnauthorized: true,
        ca: process.env.BILLING_CA_BASE64 ? Buffer.from(process.env.BILLING_CA_BASE64, 'base64').toString() : undefined,
      },
    })
    store = new PostgresBillingStore(postgresJsClient(sql), 'siftwake')
  }
  return new BillingService({
    app: 'siftwake',
    checkoutHost: new URL(SIFTWAKE_APP_ORIGIN).hostname,
    plans: SIFTWAKE_PLANS,
    gateways: gatewaysFromEnv(process.env, log, "siftwake"),
    store,
    routing: process.env.PAYMENT_GATEWAYS,
    log,
  })
}

/** The configured billing service, created once per server instance. */
export function billing(): Promise<BillingService> {
  return (state.siftwakeBilling ??= build().catch((error: unknown) => {
    delete state.siftwakeBilling
    throw error
  }))
}

// Supabase may refresh the account session while a billing request reads it.
// The refreshed cookies must reach the browser, so each request keeps its client.
const accounts = new WeakMap<Request, NonNullable<ReturnType<typeof accountClient>>>()

export async function billingUser(request: Request): Promise<BillingUser | null> {
  const req = request as NextRequest
  const account = accounts.get(request)
  if (account) {
    const identity = await account.identity().catch(() => null)
    return identity?.accountId ? { id: identity.accountId, email: identity.name } : null
  }
  if (hasAccountCookie(req)) return null
  // The studio owner (owner key or local studio); invited members cannot buy plans.
  const identity = await authenticate(req, req.cookies.get('helion-auth')?.value).catch(() => null)
  if (!identity || identity.role !== 'owner' || identity.scope) return null
  return { id: identity.accountId ?? 'studio-owner' }
}

export const billingHandlers = billingRoutes({
  service: billing,
  user: billingUser,
  origin: (request) => {
    const req = request as NextRequest
    if (loopback(req)) return 'http://' + req.headers.get('host')
    return new URL(req.url).origin === 'https://siftwake-app.vercel.app' ? 'https://siftwake-app.vercel.app' : accountOrigin(req)
  },
  cancelPath: '/pricing',
  portalReturnPath: '/#pricing',
  log,
})

/** Runs a signed-in billing handler and carries any refreshed account cookies. */
export function withAccount(handler: (request: Request) => Promise<Response>) {
  return async (req: NextRequest) => {
    let account: ReturnType<typeof accountClient> = null
    try {
      account = hasAccountCookie(req) ? accountClient(req) : null
    } catch {
      account = null
    }
    if (account) accounts.set(req, account)
    const response = await handler(req)
    if (!account) return response
    return account.apply(
      new NextResponse(response.body, { status: response.status, headers: response.headers }),
    )
  }
}
