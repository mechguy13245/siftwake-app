import { NextRequest, NextResponse } from 'next/server'
import { ZodError } from 'zod'
import { authenticate, checkRequest, localAccess, loopback, login, session } from '@/lib/server/auth'
import { execute, snapshot } from '@/lib/server/studio'
import { Problem, expect } from '@/lib/server/db'
import { SourceError } from '@/lib/connectors/records'
import { accountClient, hasAccountCookie } from '@/lib/server/account-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300
const cookie = 'helion-auth'
function json(payload: unknown, status = 200) {
  return NextResponse.json(payload, { status, headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
}
async function body(req: NextRequest) {
  const reader = req.body?.getReader()
  expect(reader, 'Expected request body.')
  let size = 0
  const chunks: Buffer[] = []
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > 3500000) {
      await reader.cancel()
      throw new Problem('Upload a smaller file.', 413)
    }
    chunks.push(Buffer.from(value))
  }
  try {
    const p = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (p && typeof p.action === 'string') return p
  } catch {}
  throw new Problem('Invalid request.')
}
async function handle(req: NextRequest) {
  let account: ReturnType<typeof accountClient> = null
  const finish = (response: NextResponse) => (account ? account.apply(response) : response)
  try {
    checkRequest(req)
    account = accountClient(req)
    const token = req.cookies.get(cookie)?.value
    const identity = () =>
      hasAccountCookie(req)
        ? account
          ? account.identity()
          : Promise.reject(new Problem('Account sign-in is temporarily unavailable.', 503))
        : authenticate(req, token)
    if (req.method === 'GET') {
      return finish(
        json(await snapshot(await identity(), req.nextUrl.searchParams.get('workspace') || undefined)),
      )
    }
    const p = await body(req)
    if (['logout', 'local', 'login'].includes(p.action)) {
      const user =
        p.action === 'logout' ? null : await login(req, p.action === 'local' ? undefined : (p.key ?? ''))
      const result = json(user ? { data: await snapshot(user) } : {})
      await account?.signOut()
      result.cookies.set(cookie, user ? await session(user) : 'out', {
        httpOnly: true,
        secure: !loopback(req),
        sameSite: 'strict',
        path: '/',
        maxAge: 43200,
      })
      return finish(result)
    }
    return finish(json(await execute(await identity(), p)))
  } catch (e) {
    if (e instanceof Problem) return finish(json({ error: e.message, local: localAccess(req) }, e.status))
    if (e instanceof ZodError)
      return finish(
        json({ error: 'Check ' + (e.issues[0]?.path.join('.') || 'fields') + ' and try again.' }, 400),
      )
    if (e instanceof SourceError) return finish(json({ error: e.message }, 400))
    console.error('Studio request failed', e instanceof Error ? e.name : 'unknown')
    return finish(json({ error: 'Studio unavailable. Check the database and server configuration.' }, 503))
  }
}
export { handle as GET, handle as POST }
