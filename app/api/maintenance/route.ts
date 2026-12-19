import { timingSafeEqual } from 'node:crypto'
import { tick } from '@/lib/server/scheduler'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 300

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (
    process.env.VERCEL_ENV !== 'production' ||
    process.env.HELION_SCHEDULER !== 'vercel' ||
    !secret ||
    secret.length < 32
  )
    return new Response(null, { status: 404 })
  const authorization = Buffer.from(request.headers.get('authorization') || '')
  const expected = Buffer.from('Bearer ' + secret)
  if (authorization.length !== expected.length || !timingSafeEqual(authorization, expected))
    return new Response(null, { status: 401 })
  try {
    return Response.json(await tick(), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch {
    return Response.json({ error: 'Maintenance incomplete.' }, { status: 503 })
  }
}
