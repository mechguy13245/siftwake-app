import { NextRequest, NextResponse } from 'next/server'
import { z, ZodError } from 'zod'
import { checkRequest } from '@/lib/server/auth'
import {
  accountClient,
  accountConfig,
  accountOrigin,
  authError,
  clearLegacySession,
} from '@/lib/server/account-auth'
import { expect, Problem } from '@/lib/server/db'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const json = (value: unknown, status = 200) =>
  NextResponse.json(value, { status, headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
const email = z.email().trim().max(254)
const password = z.string().min(8, 'Use at least 8 characters.').max(128)

async function body(req: NextRequest): Promise<Record<string, unknown>> {
  const reader = req.body?.getReader()
  expect(reader, 'Expected request body.')
  const chunks: Buffer[] = []
  let size = 0
  while (true) {
    const { done, value } = await reader!.read()
    if (done) break
    size += value.length
    if (size > 16384) {
      await reader!.cancel()
      throw new Problem('Use a smaller request.', 413)
    }
    chunks.push(Buffer.from(value))
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
  } catch {}
  throw new Problem('Invalid request.')
}

export async function GET() {
  try {
    return json({
      enabled: !!accountConfig(),
      emailEnabled: !!accountConfig() && process.env.SIFTWAKE_EMAIL_AUTH_ENABLED === '1',
    })
  } catch {
    return json({ enabled: false, error: 'Account sign-in is temporarily unavailable.' }, 503)
  }
}

export async function POST(req: NextRequest) {
  let context: ReturnType<typeof accountClient> = null
  try {
    checkRequest(req)
    const input = await body(req)
    context = accountClient(req)
    expect(context, 'Account sign-in is temporarily unavailable.', 503)
    expect(
      input.action === 'google' || process.env.SIFTWAKE_EMAIL_AUTH_ENABLED === '1',
      'Continue with Google to sign in.',
      503,
    )
    const auth = context!.client.auth
    const origin = accountOrigin(req)
    let response: NextResponse
    switch (input.action) {
      case 'google': {
        const { data, error } = await auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: origin + '/auth/callback', skipBrowserRedirect: true },
        })
        authError(error, 'Google sign-in is temporarily unavailable. Please try again.')
        expect(data.url, 'Google sign-in is temporarily unavailable.', 503)
        response = json({ url: data.url })
        break
      }
      case 'login': {
        const { error } = await auth.signInWithPassword({
          email: email.parse(input.email),
          password: z.string().min(1).max(128).parse(input.password),
        })
        authError(error, 'Check your email and password, and confirm your email before signing in.')
        await context!.identity()
        response = clearLegacySession(json({ ok: true, redirect: '/' }), req)
        break
      }
      case 'signup': {
        const { data, error } = await auth.signUp({
          email: email.parse(input.email),
          password: password.parse(input.password),
          options: { emailRedirectTo: origin + '/auth/confirm' },
        })
        authError(
          error,
          'Unable to create an account. If you already have one, sign in or reset your password.',
        )
        if (data.session) {
          await context!.identity()
          response = clearLegacySession(json({ ok: true, redirect: '/' }), req)
        } else
          response = json({
            ok: true,
            message:
              'Check your email to confirm your account, and open the link in this browser. If you already have an account, sign in or reset your password.',
          })
        break
      }
      case 'reset': {
        const { error } = await auth.resetPasswordForEmail(email.parse(input.email), {
          redirectTo: origin + '/auth/recovery',
        })
        authError(error, 'Unable to send a recovery email right now. Please try again later.')
        response = json({
          ok: true,
          message:
            'If an account matches that email, you will receive a password reset link. Open it in this browser.',
        })
        break
      }
      case 'password': {
        await context!.identity()
        const { error } = await auth.updateUser({ password: password.parse(input.password) })
        authError(error, 'Unable to update your password. Request a new reset link and try again.')
        response = json({ ok: true, redirect: '/' })
        break
      }
      default:
        throw new Problem('Unknown account action.')
    }
    return context!.apply(response)
  } catch (error) {
    const response =
      error instanceof Problem
        ? json({ error: error.message }, error.status)
        : error instanceof ZodError
          ? json({ error: 'Enter a valid email and a password of 8–128 characters.' }, 400)
          : json({ error: 'Account sign-in is temporarily unavailable. Please try again.' }, 503)
    return context ? context.apply(response) : response
  }
}
