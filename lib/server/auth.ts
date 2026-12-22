import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import { z } from 'zod'
import type { Account } from '../types'
import { db, expect, isLocal, Problem } from './db'

export type Identity = Account & { scope?: string; memberId?: string; accountId?: string }
const digest = (s: string) => createHash('sha256').update(s).digest()
const isOwnerKey = (s: string) => {
  const secret = process.env.HELION_OWNER_KEY
  return !!secret && secret.length >= 32 && timingSafeEqual(digest(secret), digest(s))
}
const unauthorized = () => new Problem('Sign in with a valid access key.', 401)
const owner = (local: boolean): Identity => ({ name: 'Studio owner', role: 'owner', local })
export function localAccess(req: Request) {
  return loopback(req) && !process.env.HELION_OWNER_KEY && !process.env.HELION_DATABASE_URL
}
export function loopback(req: Request) {
  const host = req.headers.get('host') || ''
  return (
    isLocal() &&
    /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host) &&
    !req.headers
      .get('x-forwarded-for')
      ?.split(',')
      .some((ip) => !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip.trim())) &&
    (!req.headers.get('x-forwarded-host') || req.headers.get('x-forwarded-host') === host)
  )
}
export const SIFTWAKE_APP_ORIGIN = 'https://app.siftwake.org'

export function checkRequest(req: Request) {
  if (!isLocal()) {
    const origin = process.env.HELION_ORIGIN || ''
    let valid = false
    try {
      const parsed = new URL(origin)
      valid = parsed.protocol === 'https:' && origin === parsed.origin
    } catch {}
    expect(
      valid && (process.env.HELION_OWNER_KEY?.length || 0) >= 32,
      'Configure a secure studio origin and owner key.',
      503,
    )
  }
  const origin = req.headers.get('origin')
  if (origin) {
    let valid = false
    try {
      valid = loopback(req)
        ? origin === 'http://' + req.headers.get('host')
        : origin === process.env.HELION_ORIGIN ||
          ((origin === SIFTWAKE_APP_ORIGIN || origin === process.env.STUDIO_WEB_ORIGIN) &&
            origin.startsWith('https://') &&
            new URL(req.url).origin === origin)
    } catch {}
    expect(valid, 'Use the studio from its own address.', 403)
  }
  expect(
    ['same-origin', 'none', null].includes(req.headers.get('sec-fetch-site')),
    'Cross-site request rejected.',
    403,
  )
  if (req.method === 'POST')
    expect(req.headers.get('content-type')?.split(';')[0] === 'application/json', 'Expected JSON.', 415)
}
async function member(where: 'id' | 'digest', key: string) {
  const { sql, blob } = await db()
  const r = blob
    ? (await blob.read()).members.find((m) => m[where] === key && Date.parse(m.expires) > Date.now())
    : (
        await sql(
          'SELECT id, name, workspace, role FROM studio_member WHERE ' + where + '=$1 AND expires>now()',
          [key],
        )
      )[0]
  if (!r) throw unauthorized()
  return {
    name: String(r.name),
    role: r.role as 'reviewer' | 'analyst',
    memberId: String(r.id),
    scope: String(r.workspace),
    local: false,
  }
}
export async function login(req: Request, key?: unknown) {
  if (typeof key === 'undefined') {
    expect(localAccess(req), 'Local access is disabled here.', 401)
    return owner(true)
  }
  if (typeof key !== 'string' || key.length < 32 || key.length > 512) throw unauthorized()
  if (isOwnerKey(key)) return owner(false)
  return member('digest', digest(key).toString('hex'))
}
async function secret() {
  return createHash('sha256')
    .update('helion/session/1')
    .update((await db()).key)
    .digest()
}
export async function session(identity: Identity) {
  expect(identity.accountId === undefined, 'Account sessions must use the identity provider.', 403)
  return new SignJWT({
    local: identity.local,
    epoch: identity.role === 'owner' ? digest(process.env.HELION_OWNER_KEY || '').toString('hex') : '',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(identity.memberId || 'owner')
    .setIssuedAt()
    .setExpirationTime('12h')
    .sign(await secret())
}
export async function authenticate(req: Request, token?: string): Promise<Identity> {
  if (!token && localAccess(req)) return owner(true)
  if (!token || token === 'out') throw unauthorized()
  try {
    const { payload: p } = await jwtVerify(token, await secret(), { algorithms: ['HS256'] })
    if (p.sub !== 'owner') return await member('id', String(p.sub))
    if (p.epoch !== digest(process.env.HELION_OWNER_KEY || '').toString('hex')) throw unauthorized()
    if (p.local && !localAccess(req)) throw unauthorized()
    return owner(!!p.local)
  } catch {
    throw unauthorized()
  }
}
export async function members(id: string) {
  const { sql, blob } = await db()
  if (blob)
    return (await blob.read()).members
      .filter((m) => m.workspace === id && Date.parse(m.expires) > Date.now())
      .map(({ id, name, role, expires }) => ({ id, name, role, expires }))
      .sort((a, b) => a.name.localeCompare(b.name))
  return sql(
    'SELECT id,name,role,expires FROM studio_member WHERE workspace=$1 AND expires>now() ORDER BY name',
    [id],
  )
}
export async function invite(id: string, p: unknown) {
  const v = z
    .object({ name: z.string().trim().min(1).max(70), role: z.enum(['analyst', 'reviewer']) })
    .parse(p)
  const key = 'hi_' + randomBytes(32).toString('base64url')
  const { sql, blob } = await db()
  if (blob) {
    const user = {
      id: randomUUID(),
      workspace: id,
      ...v,
      digest: digest(key).toString('hex'),
      expires: new Date(Date.now() + 30 * 86400000).toISOString(),
    }
    await blob.update((doc) => {
      expect(
        doc.workspaces.some((w) => w.id === id),
        'Workspace unavailable.',
        404,
      )
      doc.members.push(user)
      return true
    })
    return key
  }
  await sql("INSERT INTO studio_member VALUES($1,$2,$3,$4,$5,now()+interval '30 days')", [
    randomUUID(),
    id,
    v.name,
    v.role,
    digest(key).toString('hex'),
  ])
  return key
}
export async function revoke(id: string, memberId: string) {
  const { sql, blob } = await db()
  if (blob)
    return blob.update((doc) => {
      const index = doc.members.findIndex((m) => m.id === memberId && m.workspace === id)
      if (index < 0) return false
      doc.members.splice(index, 1)
      return true
    })
  await sql('DELETE FROM studio_member WHERE workspace=$1 AND id=$2', [id, memberId])
}
