import { createServerClient, type CookieOptions } from '@supabase/ssr'
import type { EmailOtpType } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { type Identity, loopback, SIFTWAKE_APP_ORIGIN } from './auth'
import { expect, isLocal, Problem } from './db'

const cookieName = 'siftwake-account'
const ownsCookie = (name: string) =>
  name === cookieName || name.startsWith(cookieName + '.') || name.startsWith(cookieName + '-')
export const hasAccountCookie = (req: NextRequest) =>
  req.cookies
    .getAll()
    .some(({ name, value }) => ownsCookie(name) && !!value && !name.includes('code-verifier'))

export function accountConfig() {
  if (process.env.SIFTWAKE_AUTH_ENABLED !== '1') return null
  const url = process.env.SIFTWAKE_SUPABASE_URL || ''
  const key = process.env.SIFTWAKE_SUPABASE_PUBLISHABLE_KEY || ''
  let valid = false
  try {
    const parsed = new URL(url)
    valid =
      !parsed.username &&
      !parsed.password &&
      !parsed.search &&
      !parsed.hash &&
      parsed.pathname === '/' &&
      (parsed.protocol === 'https:' ||
        (isLocal() && parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname)))
  } catch {}
  expect(valid && key.length >= 20, 'Account sign-in is temporarily unavailable.', 503)
  return { url, key }
}

export function accountOrigin(req: NextRequest) {
  if (loopback(req)) return 'http://' + req.headers.get('host')
  // Use the same branded host that issued the PKCE cookie.
  if (new URL(req.url).origin === SIFTWAKE_APP_ORIGIN) return SIFTWAKE_APP_ORIGIN
  const configured = process.env.SIFTWAKE_AUTH_ORIGIN || process.env.HELION_ORIGIN || ''
  let valid = false
  try {
    valid = new URL(configured).origin === configured && configured.startsWith('https://')
  } catch {}
  expect(valid, 'Account sign-in is temporarily unavailable.', 503)
  return configured
}

export function accountClient(req: NextRequest) {
  const config = accountConfig()
  if (!config) return null
  const pending = new Map<string, { name: string; value: string; options: CookieOptions }>()
  const headers = new Map<string, string>()
  const base = {
    httpOnly: true,
    secure: !loopback(req),
    sameSite: 'lax' as const,
    path: '/',
    maxAge: 30 * 86400,
  }
  const client = createServerClient(config.url, config.key, {
    cookieOptions: { ...base, name: cookieName },
    cookies: {
      getAll: () => req.cookies.getAll().filter(({ name }) => ownsCookie(name)),
      setAll: (cookies, extraHeaders) => {
        for (const c of cookies) if (ownsCookie(c.name)) pending.set(c.name, c)
        for (const [name, value] of Object.entries(extraHeaders)) headers.set(name, value)
      },
    },
  })
  return {
    client,
    apply(response: NextResponse) {
      for (const c of pending.values())
        response.cookies.set(c.name, c.value, {
          ...c.options,
          httpOnly: true,
          secure: base.secure,
          sameSite: 'lax',
          path: '/',
        })
      for (const [name, value] of headers) response.headers.set(name, value)
      response.headers.set('Cache-Control', 'private, no-store, max-age=0')
      return response
    },
    async identity(): Promise<Identity> {
      const { data, error } = await client.auth.getUser()
      const user = data.user
      expect(
        !error &&
          user &&
          z.uuid().safeParse(user.id).success &&
          user.email &&
          user.email_confirmed_at &&
          !user.is_anonymous,
        'Your session has expired. Sign in again.',
        401,
      )
      return {
        name: user!.email!.slice(0, 120),
        role: 'owner',
        local: false,
        accountId: user!.id.toLowerCase(),
      }
    },
    async signOut() {
      // A local sign-out leaves this person's other product sessions intact.
      if (hasAccountCookie(req)) await client.auth.signOut({ scope: 'local' })
      for (const c of req.cookies.getAll())
        if (ownsCookie(c.name))
          pending.set(c.name, { name: c.name, value: '', options: { ...base, maxAge: 0 } })
    },
  }
}

export function clearLegacySession(response: NextResponse, req: NextRequest) {
  response.cookies.set('helion-auth', 'out', {
    httpOnly: true,
    secure: !loopback(req),
    sameSite: 'strict',
    path: '/',
    maxAge: 43200,
  })
  return response
}

export function accountRedirect(req: NextRequest, path: string) {
  const destination = new URL(path, accountOrigin(req))
  destination.hash = '#'
  return NextResponse.redirect(destination, {
    status: 303,
    headers: {
      'Cache-Control': 'private, no-store, max-age=0',
      'Referrer-Policy': 'no-referrer',
    },
  })
}

export async function finishAccountAuth(req: NextRequest, flow: 'google' | 'confirm' | 'recovery') {
  let context: ReturnType<typeof accountClient> = null
  try {
    context = accountClient(req)
    expect(context, 'Account sign-in is temporarily unavailable.', 503)
    expect(
      flow === 'google' || process.env.SIFTWAKE_EMAIL_AUTH_ENABLED === '1',
      'Continue with Google to sign in.',
    )
    const params = req.nextUrl.searchParams
    const fields = ['code', 'token_hash', 'type']
    expect(
      !['error', 'error_code', 'error_description'].some((name) => params.has(name)) &&
        fields.every((name) => params.getAll(name).length <= 1),
      'Invalid sign-in link.',
    )
    const code = params.get('code')
    const tokenHash = params.get('token_hash')
    const type = params.get('type')
    if (code && !params.has('token_hash') && !params.has('type')) {
      expect(code.length <= 4096, 'Invalid sign-in link.')
      const { error } = await context!.client.auth.exchangeCodeForSession(code)
      expect(!error, 'Invalid sign-in link.')
    } else {
      const allowed =
        flow === 'recovery'
          ? ['recovery']
          : flow === 'confirm'
            ? ['signup', 'invite', 'email', 'email_change', 'magiclink']
            : []
      expect(
        !params.has('code') && tokenHash && tokenHash.length <= 4096 && type && allowed.includes(type),
        'Invalid sign-in link.',
      )
      const { error } = await context!.client.auth.verifyOtp({
        token_hash: tokenHash!,
        type: type as EmailOtpType,
      })
      expect(!error, 'Invalid sign-in link.')
    }
    await context!.identity()
    return context!.apply(
      clearLegacySession(accountRedirect(req, flow === 'recovery' ? '/reset-password' : '/'), req),
    )
  } catch {
    const response = accountRedirect(req, '/login?message=' + (flow === 'google' ? 'cancelled' : 'confirm'))
    return context ? context.apply(response) : response
  }
}

export function authError(error: { status?: number; code?: string } | null, message: string) {
  if (!error) return
  if (error.status === 429 || error.code?.includes('rate_limit'))
    throw new Problem('Too many attempts. Please wait a few minutes and try again.', 429)
  if (error.code === 'email_address_not_authorized' || error.code === 'unexpected_failure')
    throw new Problem('Email delivery is temporarily unavailable. You can continue with Google.', 503)
  throw new Problem(message, 400)
}
