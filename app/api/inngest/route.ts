import { timingSafeEqual } from 'node:crypto'
import { Inngest } from 'inngest'
import { serve } from 'inngest/next'
import { NextRequest } from 'next/server'
import { dueTargets, checkTarget } from '@/lib/server/scheduler'

export const maxDuration = 300
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const client = new Inngest({ id: 'helion-intel', isDev: false })
const scheduled = client.createFunction(
  {
    id: 'maintain-studio',
    retries: 2,
    concurrency: 1,
    triggers: [{ cron: '*/15 * * * *' }],
  },
  async ({ step }) => {
    // A signed sync is allowed while the original Vercel cron is still running.
    if (process.env.HELION_SCHEDULER !== 'inngest') return { skipped: true }
    const targets = await step.run('due-workspaces', dueTargets)
    for (const [index, token] of targets.entries()) await step.run('check-' + index, () => checkTarget(token))
    return { count: targets.length }
  },
)

const origin = process.env.HELION_ORIGIN
const path = '/api/inngest'
const handlers = serve({ client, functions: [scheduled], serveOrigin: origin, servePath: path })
function enabled() {
  return !!(
    origin?.startsWith('https://') &&
    process.env.NODE_ENV === 'production' &&
    (!process.env.VERCEL || process.env.VERCEL_ENV === 'production') &&
    (process.env.HELION_DATABASE_URL || process.env.HELION_STORAGE === 'blob') &&
    process.env.INNGEST_SIGNING_KEY &&
    !process.env.INNGEST_DEV &&
    (process.env.HELION_SCHEDULER === 'inngest' ||
      (process.env.HELION_SCHEDULER === 'vercel' && process.env.HELION_INNGEST_SYNC === '1'))
  )
}
const off = () => new Response(null, { status: 404 })
export function GET(request: NextRequest) {
  return enabled() ? handlers.GET(request, undefined) : off()
}
export function POST(request: NextRequest) {
  return enabled() ? handlers.POST(request, undefined) : off()
}
export function PUT(request: NextRequest) {
  if (!enabled()) return off()
  // Inngest authenticates direct syncs with its SDK signature. Operators can
  // instead request an indirect sync with the existing maintenance credential.
  if (request.headers.get('x-inngest-sync-kind') === 'in_band') return handlers.PUT(request, undefined)
  const secret = process.env.CRON_SECRET
  const given = Buffer.from(request.headers.get('authorization') || '')
  const expected = Buffer.from('Bearer ' + secret)
  if (!secret || secret.length < 32 || given.length !== expected.length || !timingSafeEqual(given, expected))
    return new Response(null, { status: 401 })
  // Strip incoming headers and query parameters before the SDK contacts Inngest.
  return handlers.PUT(new NextRequest(origin + path, { method: 'PUT' }), undefined)
}
