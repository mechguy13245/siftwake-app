import { after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NextRequest, NextResponse } from 'next/server'

// The real provider SDK talks only to this disposable local HTTP fixture.
// No inherited storage, provider credentials or production accounts are used.
for (const name of [
  'HELION_DATABASE_URL',
  'BILLING_DATABASE_URL',
  'DODO_PAYMENTS_ENVIRONMENT',
  'KELVIQ_ENVIRONMENT',
  'WHOP_ENVIRONMENT',
  'RAZORPAY_KEY_ID',
  'HELION_METRICS_URL',
  'HELION_METRICS_CA_BASE64',
  'HELION_OWNER_KEY',
  'HELION_STORAGE',
  'HELION_DATA_KEY',
  'VERCEL',
  'VERCEL_ENV',
  'SIFTWAKE_SUPABASE_URL',
  'SIFTWAKE_SUPABASE_PUBLISHABLE_KEY',
  'STUDIO_WEB_ORIGIN',
  'SIFTWAKE_AUTH_ORIGIN',
])
  delete process.env[name]
const directory = await mkdtemp(join(tmpdir(), 'siftwake-provider-auth-'))
Object.assign(process.env, {
  HELION_LOCAL: '1',
  HELION_DATA_DIR: directory,
  HELION_ORIGIN: 'https://siftwake.example',
  SIFTWAKE_AUTH_ENABLED: '1',
  SIFTWAKE_EMAIL_AUTH_ENABLED: '1',
  SIFTWAKE_SUPABASE_PUBLISHABLE_KEY: 'local-provider-fixture-key-only',
})

const userA = {
  id: 'a1000000-0000-4000-8000-000000000001',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'account-a@example.test',
  email_confirmed_at: '2026-12-01T00:00:00Z',
  confirmed_at: '2026-12-01T00:00:00Z',
  created_at: '2026-12-01T00:00:00Z',
  app_metadata: { provider: 'email' },
  user_metadata: { role: 'owner' },
  identities: [],
  is_anonymous: false,
}
const userB = { ...userA, id: 'b2000000-0000-4000-8000-000000000002', email: 'account-b@example.test' }
let verifiedUser: Record<string, unknown> = userA
let rejectedUser = false
let responseError: { status: number; code: string } | null = null
let accessCounter = 0
let sessionExpired = false
const usedEmailTokens = new Set<string>()
const calls: {
  method: string
  path: string
  search: URLSearchParams
  body: Record<string, unknown>
  authorization?: string
}[] = []
const session = () => ({
  access_token: 'local-access-' + ++accessCounter,
  refresh_token: 'local-refresh-' + accessCounter,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + (sessionExpired ? -60 : 3600),
  user: userA,
})
const provider = createServer(async (req, res) => {
  const url = new URL(req.url!, 'http://fixture.test')
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(Buffer.from(chunk))
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}
  calls.push({
    method: req.method!,
    path: url.pathname,
    search: url.searchParams,
    body,
    authorization: req.headers.authorization,
  })
  res.setHeader('content-type', 'application/json')
  res.setHeader('x-supabase-api-version', '2024-01-01')
  const send = (value: unknown, status = 200) => {
    res.statusCode = status
    res.end(JSON.stringify(value))
  }
  if (responseError)
    return send(
      { code: responseError.code, msg: 'Private provider diagnostic must not be exposed.' },
      responseError.status,
    )
  if (url.pathname === '/auth/v1/token') {
    if (url.searchParams.get('grant_type') === 'password' && body.password !== 'fixture-password')
      return send(
        { code: 'invalid_credentials', msg: 'Private provider diagnostic must not be exposed.' },
        400,
      )
    if (
      url.searchParams.get('grant_type') === 'pkce' &&
      (!body.code_verifier || body.auth_code !== 'accepted-code')
    )
      return send({ code: 'bad_code_verifier', msg: 'Invalid callback fixture.' }, 400)
    if (url.searchParams.get('grant_type') === 'refresh_token') sessionExpired = false
    return send(session())
  }
  if (url.pathname === '/auth/v1/user') {
    if (rejectedUser || !req.headers.authorization?.startsWith('Bearer local-access-'))
      return send({ code: 'session_not_found', msg: 'Session is no longer valid.' }, 401)
    return send(verifiedUser)
  }
  if (url.pathname === '/auth/v1/signup') return send({ ...userA, email_confirmed_at: undefined })
  if (url.pathname === '/auth/v1/recover' || url.pathname === '/auth/v1/logout') return send({})
  if (url.pathname === '/auth/v1/verify') {
    if (body.token_hash !== 'accepted-email-token' || usedEmailTokens.has(body.token_hash))
      return send({ code: 'otp_expired', msg: 'Expired fixture.' }, 403)
    usedEmailTokens.add(body.token_hash)
    return send(session())
  }
  return send({ code: 'unexpected_endpoint', msg: url.pathname }, 404)
})
await new Promise<void>((resolve) => provider.listen(0, '127.0.0.1', resolve))
const address = provider.address()
assert.ok(address && typeof address !== 'string')
const providerOrigin = `http://127.0.0.1:${address.port}`
process.env.SIFTWAKE_SUPABASE_URL = providerOrigin

const { accountClient, hasAccountCookie } = await import('../lib/server/account-auth')
const authRoute = await import('../app/api/auth/route')
const studioRoute = await import('../app/api/studio/route')
const callbackRoute = await import('../app/auth/callback/route')
const confirmRoute = await import('../app/auth/confirm/route')
const recoveryRoute = await import('../app/auth/recovery/route')
const { db, insert, list, Problem } = await import('../lib/server/db')
const { blank, date } = await import('../lib/server/example')
for (const id of ['demo-vidlash', 'studio-vidlash', 'demo-gateleaf'])
  await insert(
    blank(id, {
      name: 'Existing studio',
      country: 'US',
      question: 'Private research',
      due: date(7),
      options: '',
      competitors: [],
    }),
  )

after(async () => {
  provider.closeAllConnections()
  await new Promise<void>((resolve, reject) => provider.close((error) => (error ? reject(error) : resolve())))
  await (await db()).close()
  await rm(directory, { recursive: true, force: true })
})
beforeEach(() => {
  calls.length = 0
  verifiedUser = userA
  rejectedUser = false
  responseError = null
  sessionExpired = false
  usedEmailTokens.clear()
  process.env.SIFTWAKE_AUTH_ENABLED = '1'
  process.env.SIFTWAKE_EMAIL_AUTH_ENABLED = '1'
  process.env.SIFTWAKE_SUPABASE_URL = providerOrigin
})

const localOrigin = 'http://127.0.0.1:3067'
function request(
  path = '/api/auth',
  input?: unknown,
  cookies = '',
  origin = localOrigin,
  headers: Record<string, string> = {},
) {
  return new NextRequest(origin + path, {
    method: input === undefined ? 'GET' : 'POST',
    headers: {
      host: new URL(origin).host,
      origin,
      ...(input === undefined ? {} : { 'content-type': 'application/json' }),
      ...(cookies ? { cookie: cookies } : {}),
      ...headers,
    },
    ...(input === undefined ? {} : { body: typeof input === 'string' ? input : JSON.stringify(input) }),
  })
}
function cookieHeader(response: NextResponse) {
  return response.cookies
    .getAll()
    .filter((cookie) => cookie.maxAge !== 0)
    .map(({ name, value }) => `${name}=${value}`)
    .join('; ')
}
async function login(origin = localOrigin) {
  const response = await authRoute.POST(
    request('/api/auth', { action: 'login', email: userA.email, password: 'fixture-password' }, '', origin),
  )
  assert.equal(response.status, 200)
  return response
}
const isUnauthorized = (error: unknown) => error instanceof Problem && error.status === 401

test('account capability is explicit and invalid configuration fails closed without returning keys', async () => {
  assert.deepEqual(await (await authRoute.GET()).json(), { enabled: true, emailEnabled: true })
  process.env.SIFTWAKE_AUTH_ENABLED = ''
  assert.deepEqual(await (await authRoute.GET()).json(), { enabled: false, emailEnabled: false })
  assert.equal((await authRoute.POST(request('/api/auth', { action: 'google' }))).status, 503)
  process.env.SIFTWAKE_AUTH_ENABLED = '1'
  process.env.SIFTWAKE_SUPABASE_URL = 'https://example.test/path?unexpected=1'
  const invalid = await authRoute.GET()
  assert.equal(invalid.status, 503)
  assert.doesNotMatch(await invalid.text(), /fixture-key|example\.test/)
})

test('Google-only configuration advertises Google and rejects email actions before provider traffic', async () => {
  delete process.env.SIFTWAKE_EMAIL_AUTH_ENABLED
  assert.deepEqual(await (await authRoute.GET()).json(), { enabled: true, emailEnabled: false })
  for (const action of ['signup', 'login', 'reset', 'password']) {
    const response = await authRoute.POST(
      request('/api/auth', { action, email: userA.email, password: 'fixture-password' }),
    )
    assert.equal(response.status, 503)
  }
  assert.equal(calls.length, 0)
  assert.equal((await authRoute.POST(request('/api/auth', { action: 'google' }))).status, 200)
  for (const [route, path] of [
    [confirmRoute, '/auth/confirm'],
    [recoveryRoute, '/auth/recovery'],
  ] as const) {
    const response = await route.GET(request(path + '?token_hash=accepted-email-token&type=signup'))
    assert.equal(response.headers.get('location'), localOrigin + '/login?message=confirm#')
  }
  assert.equal(calls.length, 0)
})

test('password sign-in uses private host-only account cookies and returns no provider tokens', async () => {
  const response = await login('https://siftwake.example')
  assert.deepEqual(await response.json(), { ok: true, redirect: '/' })
  const accountCookies = response.cookies
    .getAll()
    .filter(({ name, value }) => name.startsWith('siftwake-account') && !!value)
  assert.ok(accountCookies.length)
  for (const cookie of accountCookies) {
    assert.equal(cookie.httpOnly, true)
    assert.equal(cookie.secure, true)
    assert.equal(cookie.sameSite, 'lax')
    assert.equal(cookie.path, '/')
    assert.equal(cookie.domain, undefined)
  }
  assert.equal(response.cookies.get('helion-auth')?.value, 'out')
  assert.match(response.headers.get('cache-control')!, /private.*no-store/)
  assert.ok(calls.some(({ path }) => path === '/auth/v1/user'))
})

test('verified provider identity wins over cached user fields and creates only its private workspace', async () => {
  const cookies = cookieHeader(await login())
  verifiedUser = userB
  const response = await studioRoute.GET(request('/api/studio', undefined, cookies))
  assert.equal(response.status, 200)
  const value = await response.json()
  assert.equal(value.user.name, userB.email)
  assert.deepEqual(
    value.workspaces.map((w: { id: string }) => w.id),
    ['account-' + userB.id],
  )
  assert.equal(value.workspace.setupRequired, true)
  assert.equal(value.workspace.evidence.length, 0)
  assert.equal(value.workspace.accountId, undefined)
  assert.equal(value.user.accountId, undefined)
  assert.ok(calls.filter(({ path }) => path === '/auth/v1/user').length >= 2)
})

test('revoked, unconfirmed, anonymous and malformed identities never fall back to local studio owner', async () => {
  const cookies = cookieHeader(await login())
  for (const user of [
    { ...userA, email_confirmed_at: undefined },
    { ...userA, is_anonymous: true },
    { ...userA, id: 'not-an-account-id' },
    { ...userA, email: '' },
  ]) {
    verifiedUser = user
    await assert.rejects(
      () => accountClient(request('/api/studio', undefined, cookies))!.identity(),
      isUnauthorized,
    )
    assert.equal((await studioRoute.GET(request('/api/studio', undefined, cookies))).status, 401)
  }
  verifiedUser = userA
  rejectedUser = true
  const revoked = await studioRoute.GET(request('/api/studio', undefined, cookies))
  assert.equal(revoked.status, 401)
  assert.doesNotMatch(await revoked.text(), /Existing studio|demo-vidlash/)
  assert.equal(
    (await studioRoute.GET(request('/api/studio', undefined, 'siftwake-account=invalid-cookie'))).status,
    401,
  )
})

test('expired provider sessions refresh cookies on a denied workspace request', async () => {
  const cookies = cookieHeader(await login())
  const parts = cookies.split('; ')
  const entry = parts.find((part) => part.startsWith('siftwake-account='))
  assert.ok(entry)
  const value = entry.slice('siftwake-account='.length)
  assert.ok(value.startsWith('base64-'))
  const saved = JSON.parse(Buffer.from(value.slice(7), 'base64url').toString())
  saved.expires_at = Math.floor(Date.now() / 1000) - 60
  const expired = parts
    .map((part) =>
      part === entry
        ? 'siftwake-account=base64-' + Buffer.from(JSON.stringify(saved)).toString('base64url')
        : part,
    )
    .join('; ')
  const denied = await studioRoute.GET(request('/api/studio?workspace=studio-vidlash', undefined, expired))
  assert.equal(denied.status, 403)
  assert.ok(calls.some(({ search }) => search.get('grant_type') === 'refresh_token'))
  assert.ok(denied.cookies.getAll().some(({ name, value }) => name.startsWith('siftwake-account') && !!value))
  assert.match(denied.headers.get('cache-control')!, /private.*no-store/)
})

test('Google starts PKCE with the exact callback and a private verifier cookie', async () => {
  const response = await authRoute.POST(request('/api/auth', { action: 'google' }))
  assert.equal(response.status, 200)
  const value = await response.json()
  const target = new URL(value.url)
  assert.equal(target.origin, providerOrigin)
  assert.equal(target.pathname, '/auth/v1/authorize')
  assert.equal(target.searchParams.get('provider'), 'google')
  assert.equal(target.searchParams.get('redirect_to'), localOrigin + '/auth/callback')
  assert.equal(target.searchParams.get('code_challenge_method'), 's256')
  assert.ok(target.searchParams.get('code_challenge'))
  const cookies = response.cookies
    .getAll()
    .filter(({ name, value }) => name.includes('code-verifier') && !!value)
  assert.ok(cookies.length)
  assert.ok(cookies.every((cookie) => cookie.httpOnly && cookie.sameSite === 'lax'))
  assert.equal(hasAccountCookie(request('/api/studio', undefined, cookieHeader(response))), false)
  assert.equal(calls.length, 0)
})

test('Google callback completes only with its verifier and ignores external destinations', async () => {
  const start = await authRoute.POST(request('/api/auth', { action: 'google' }))
  const completed = await callbackRoute.GET(
    request(
      '/auth/callback?code=accepted-code&next=https://unrelated.example',
      undefined,
      cookieHeader(start),
      localOrigin,
      { 'sec-fetch-site': 'cross-site' },
    ),
  )
  assert.equal(completed.status, 303)
  assert.equal(completed.headers.get('location'), localOrigin + '/#')
  assert.equal(completed.headers.get('referrer-policy'), 'no-referrer')
  assert.equal(completed.cookies.get('helion-auth')?.value, 'out')
  assert.ok(hasAccountCookie(request('/api/studio', undefined, cookieHeader(completed))))
  const exchange = calls.find(({ search }) => search.get('grant_type') === 'pkce')
  assert.ok(exchange?.body.code_verifier)
  const missing = await callbackRoute.GET(request('/auth/callback?code=accepted-code'))
  assert.equal(missing.headers.get('location'), localOrigin + '/login?message=cancelled#')
})

test('malformed and duplicate callback fields reject without contacting the provider', async () => {
  const queries = [
    'code=one&code=two',
    'code=accepted-code&token_hash=accepted-email-token&type=signup',
    'error=denied&code=accepted-code',
    'error_code=denied',
    'code=',
    'token_hash=accepted-email-token&type=signup&type=recovery',
    'token_hash=accepted-email-token&token_hash=another&type=signup',
    'code=&token_hash=accepted-email-token&type=signup',
  ]
  for (const query of queries) {
    const response = await confirmRoute.GET(request('/auth/confirm?' + query))
    assert.equal(response.status, 303)
    assert.equal(response.headers.get('location'), localOrigin + '/login?message=confirm#')
  }
  assert.equal(calls.length, 0)
})

test('signup waits for confirmation without giving access or exposing provider response details', async () => {
  const response = await authRoute.POST(
    request('/api/auth', { action: 'signup', email: 'new-account@gmail.com', password: 'fixture-password' }),
  )
  assert.equal(response.status, 200)
  const value = await response.json()
  assert.equal(value.ok, true)
  assert.match(value.message, /confirm/i)
  assert.equal(value.redirect, undefined)
  assert.equal(hasAccountCookie(request('/api/studio', undefined, cookieHeader(response))), false)
  const signup = calls.find(({ path }) => path === '/auth/v1/signup')!
  assert.equal(signup.body.email, 'new-account@gmail.com')
  assert.equal(signup.search.get('redirect_to'), localOrigin + '/auth/confirm')
  assert.ok(!JSON.stringify(value).includes('local-access-'))
})

test('email confirmation accepts the supported link once and limits token types to the proper route', async () => {
  const completed = await confirmRoute.GET(
    request('/auth/confirm?token_hash=accepted-email-token&type=signup&next=https://unrelated.example'),
  )
  assert.equal(completed.headers.get('location'), localOrigin + '/#')
  assert.ok(hasAccountCookie(request('/api/studio', undefined, cookieHeader(completed))))
  const replay = await confirmRoute.GET(request('/auth/confirm?token_hash=accepted-email-token&type=signup'))
  assert.equal(replay.headers.get('location'), localOrigin + '/login?message=confirm#')
  const before = calls.length
  const wrongFlow = await confirmRoute.GET(
    request('/auth/confirm?token_hash=accepted-email-token&type=recovery'),
  )
  assert.equal(wrongFlow.headers.get('location'), localOrigin + '/login?message=confirm#')
  assert.equal(calls.length, before)
  const expired = await confirmRoute.GET(request('/auth/confirm?token_hash=expired-token&type=signup'))
  assert.equal(expired.headers.get('location'), localOrigin + '/login?message=confirm#')
})

test('recovery uses its exact redirect and password updates require a verified account session', async () => {
  const reset = await authRoute.POST(request('/api/auth', { action: 'reset', email: userA.email }))
  assert.equal(reset.status, 200)
  assert.match((await reset.json()).message, /If an account/)
  assert.equal(
    calls.find(({ path }) => path === '/auth/v1/recover')?.search.get('redirect_to'),
    localOrigin + '/auth/recovery',
  )
  const recovered = await recoveryRoute.GET(
    request('/auth/recovery?token_hash=accepted-email-token&type=recovery'),
  )
  assert.equal(recovered.headers.get('location'), localOrigin + '/reset-password#')
  const update = await authRoute.POST(
    request('/api/auth', { action: 'password', password: 'new-fixture-password' }, cookieHeader(recovered)),
  )
  assert.equal(update.status, 200)
  assert.ok(
    calls.some(
      ({ method, path, body }) =>
        method === 'PUT' && path === '/auth/v1/user' && body.password === 'new-fixture-password',
    ),
  )
  const anonymous = await authRoute.POST(
    request('/api/auth', { action: 'password', password: 'new-fixture-password' }),
  )
  assert.equal(anonymous.status, 401)
})

test('sign-out clears only this product cookies and revokes only its local provider session', async () => {
  const cookies = cookieHeader(await login()) + '; other-product-session=preserve'
  const response = await studioRoute.POST(request('/api/studio', { action: 'logout' }, cookies))
  assert.equal(response.status, 200)
  const logout = calls.find(({ path }) => path === '/auth/v1/logout')
  assert.equal(logout?.search.get('scope'), 'local')
  assert.ok(
    response.cookies.getAll().some(({ name, maxAge }) => name.startsWith('siftwake-account') && maxAge === 0),
  )
  assert.equal(response.cookies.get('helion-auth')?.value, 'out')
  assert.equal(response.cookies.get('other-product-session'), undefined)
})

test('cross-site, non-JSON, malformed, oversized and invalid-input requests stop before provider traffic', async () => {
  const input = { action: 'login', email: userA.email, password: 'fixture-password' }
  assert.equal(
    (
      await authRoute.POST(
        request('/api/auth', input, '', localOrigin, { origin: 'https://unrelated.example' }),
      )
    ).status,
    403,
  )
  assert.equal(
    (await authRoute.POST(request('/api/auth', input, '', localOrigin, { 'sec-fetch-site': 'cross-site' })))
      .status,
    403,
  )
  assert.equal(
    (await authRoute.POST(request('/api/auth', input, '', localOrigin, { 'content-type': 'text/plain' })))
      .status,
    415,
  )
  assert.equal((await authRoute.POST(request('/api/auth', '{malformed'))).status, 400)
  assert.equal(
    (await authRoute.POST(request('/api/auth', { ...input, oversized: 'x'.repeat(20000) }))).status,
    413,
  )
  assert.equal(
    (await authRoute.POST(request('/api/auth', { action: 'signup', email: 'bad', password: 'short' })))
      .status,
    400,
  )
  assert.equal((await authRoute.POST(request('/api/auth', { action: 'unrecognized' }))).status, 400)
  assert.equal(calls.length, 0)
})

test('provider failures return useful generic messages without exposing private diagnostics', async () => {
  const badLogin = await authRoute.POST(
    request('/api/auth', { action: 'login', email: userA.email, password: 'wrong-password' }),
  )
  assert.equal(badLogin.status, 400)
  assert.doesNotMatch(await badLogin.text(), /Private provider diagnostic/)
  responseError = { status: 429, code: 'over_request_rate_limit' }
  const limited = await authRoute.POST(
    request('/api/auth', { action: 'signup', email: userA.email, password: 'fixture-password' }),
  )
  assert.equal(limited.status, 429)
  assert.match((await limited.json()).error, /wait a few minutes/i)
  responseError = { status: 403, code: 'email_address_not_authorized' }
  const mail = await authRoute.POST(request('/api/auth', { action: 'reset', email: userA.email }))
  assert.equal(mail.status, 503)
  assert.match((await mail.json()).error, /continue with Google/i)
})

test('provider cookies cannot silently gain legacy owner scope when account sign-in is disabled', async () => {
  const cookies = cookieHeader(await login())
  const before = (await list()).map(({ id }) => id).sort()
  process.env.SIFTWAKE_AUTH_ENABLED = ''
  const response = await studioRoute.GET(request('/api/studio', undefined, cookies))
  assert.equal(response.status, 503)
  assert.deepEqual((await list()).map(({ id }) => id).sort(), before)
})

test('stopping renewal uses the signed-in provider account and rejects an expired session', async (t) => {
  const { DELETE } = await import('../app/api/billing/portal/route')
  const { BillingService } = await import('../lib/payments/service')
  const stop = t.mock.method(BillingService.prototype, 'stopRenewal', async () => {})
  const cookies = cookieHeader(await login())
  const cancel = () => DELETE(new NextRequest(localOrigin + '/api/billing/portal', {
    method: 'DELETE',
    headers: { host: new URL(localOrigin).host, origin: localOrigin, cookie: cookies, 'content-type': 'application/json' },
    body: JSON.stringify({ subscriptionId: 'sub_Fixture' }),
  }))
  assert.equal((await cancel()).status, 200)
  assert.deepEqual(stop.mock.calls[0].arguments, [userA.id, 'sub_Fixture'])
  rejectedUser = true
  assert.equal((await cancel()).status, 401)
  assert.equal(stop.mock.callCount(), 1)
})
