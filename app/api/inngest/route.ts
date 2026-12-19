import { Inngest } from 'inngest'
import { serve } from 'inngest/next'
import { checkWorkspace } from '@/lib/server/scheduler'
import { list } from '@/lib/server/db'
export const maxDuration = 300
export const runtime = 'nodejs'
const client = new Inngest({ id: 'helion-intel' })
const scheduled = client.createFunction(
  {
    id: 'maintain-studio',
    retries: 2,
    concurrency: 1,
    triggers: [{ cron: '*/15 * * * *' }],
  },
  async ({ step }) => {
    const ids = await step.run('active-workspaces', async () => (await list()).map((w) => w.id))
    for (const id of ids) await step.run('check-' + id, () => checkWorkspace(id))
    return { count: ids.length }
  },
)
const handlers = serve({ client, functions: [scheduled] })
const enabled = !!(
  (process.env.HELION_DATABASE_URL || process.env.HELION_STORAGE === 'blob') &&
  process.env.INNGEST_SIGNING_KEY &&
  process.env.HELION_SCHEDULER === 'inngest' &&
  process.env.NODE_ENV === 'production' &&
  !process.env.INNGEST_DEV
)
const off = () => new Response(null, { status: 404 })
export const GET = enabled ? handlers.GET : off
export const PUT = enabled ? handlers.PUT : off
export const POST = enabled ? handlers.POST : off
