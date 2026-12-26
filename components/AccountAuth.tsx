'use client'

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowRight, ArrowUpRight, CheckCircle2, LoaderCircle } from 'lucide-react'
import { PublicResources } from './PublicResources'
import { Brand, ErrorText } from './ui'
import styles from './AccountAuth.module.css'

type Mode = 'login' | 'signup' | 'reset' | 'password'
type Capability = 'loading' | 'enabled' | 'disabled' | 'error'
type AuthResponse = { ok?: boolean; redirect?: string; url?: string; message?: string; error?: string }

const callbackMessages: Record<string, string> = {
  cancelled: 'Sign-in was not completed. Please try again.',
  confirm: 'This sign-in link could not be confirmed. Try signing in again or request a new link.',
}

const screens: Record<Mode, { title: string; intro: string; submit: string }> = {
  login: {
    title: 'Studio sign in',
    intro: 'Continue with Google or sign in with your email address.',
    submit: 'Sign in with email',
  },
  signup: {
    title: 'Create your account',
    intro: 'Start a private research workspace with Google or your email address, including Gmail.',
    submit: 'Create account',
  },
  reset: {
    title: 'Reset your password',
    intro: 'Enter your email address to request a password reset link.',
    submit: 'Send reset link',
  },
  password: {
    title: 'Choose a new password',
    intro: 'Use at least 8 characters for your new password.',
    submit: 'Save new password',
  },
}

export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="sign-in">
      <aside className="sign-art" aria-label="Siftwake">
        <a className="home" href="https://www.siftwake.org/" aria-label="Siftwake home">
          <Brand />
        </a>
        <div>
          <p className="sign-title">
            Know what to
            <br />
            <em>build next.</em>
          </p>
          <p className="sign-copy">Compare public competitor changes and authorized feedback in a private research workspace.</p>
        </div>
      </aside>
      <section className="auth">
        <a className="mobile-home" href="https://www.siftwake.org/" aria-label="Siftwake home">
          <Brand />
        </a>
        <h1>{title}</h1>
        {children}
        <div className={styles.resources}>
          <p className="footnote">Siftwake uses AI to group feedback and can use a language model for competitor discovery. In the fictional example, 13 of 37 records relate to revision costs. The brief links those records to a proposed product test.</p>
          <a className="sample-link" href="/sample-brief">
            Explore the sample brief <ArrowUpRight size={15} />
          </a>
          <a className="sample-link" href="/pricing">
            View pricing <ArrowRight size={15} />
          </a>
        </div>
        <PublicResources />
        <p className="footnote muted">
          Starting your own studio?{' '}
          <a className="inline-link" href="https://github.com/mechguy13245/siftwake-app#readme">
            Set up Siftwake locally
          </a>
        </p>
      </section>
    </main>
  )
}

export function AccountScreen({ mode }: { mode: Mode }) {
  return (
    <AuthShell title={screens[mode].title}>
      <AccountAuth mode={mode} />
    </AuthShell>
  )
}

export function AccountAuth({ mode, children }: { mode: Mode; children?: ReactNode }) {
  const [capability, setCapability] = useState<Capability>('loading')
  const [emailEnabled, setEmailEnabled] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [callbackMessage, setCallbackMessage] = useState('')
  const submitting = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const details = screens[mode]
  const accountEntry = mode === 'login' || mode === 'signup'

  useEffect(() => {
    const controller = new AbortController()
    setCapability('loading')
    fetch('/api/auth', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error('Account sign-in is temporarily unavailable.')
        const result = await response.json()
        if (typeof result.enabled !== 'boolean') throw Error('Could not read account settings.')
        if (!controller.signal.aborted) {
          setEmailEnabled(result.emailEnabled === true)
          setCapability(result.enabled ? 'enabled' : 'disabled')
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setCapability('error')
      })
    return () => controller.abort()
  }, [attempt])

  useEffect(() => {
    const key = new URLSearchParams(window.location.search).get('message') || ''
    setCallbackMessage(callbackMessages[key] || '')
  }, [])

  async function request(action: Mode | 'google', fields: { email?: string; password?: string } = {}) {
    if (submitting.current) return
    submitting.current = true
    setPending(action)
    setError('')
    setMessage('')
    setCallbackMessage('')
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, ...fields }),
      })
      const result: AuthResponse = await response.json().catch(() => ({}))
      if (!response.ok) throw Error(result.error || 'Could not complete this request. Please try again.')
      if (action === 'google') {
        let provider: URL
        try {
          provider = new URL(result.url || '')
        } catch {
          throw Error('Could not start Google sign-in. Please try again.')
        }
        if (provider.protocol !== 'https:') throw Error('Could not start Google sign-in. Please try again.')
        window.location.assign(provider.href)
        return
      }
      if (!result.ok) throw Error('Could not complete this request. Please try again.')
      form.current?.reset()
      if (result.redirect) {
        try {
          localStorage.setItem('helion.sessionChanged', String(Date.now()))
        } catch {}
        // The server chooses the session; account forms always return to this studio.
        window.location.assign('/')
        return
      }
      setMessage(
        mode === 'reset'
          ? 'If an account can use password recovery, a reset link will arrive in its inbox. Check your spam folder too.'
          : 'Check your inbox to confirm your email address, then return to sign in. If you already have an account, you can sign in or reset your password.',
      )
    } catch (cause) {
      setError(
        cause instanceof TypeError
          ? 'Could not reach account sign-in. Check your connection and try again.'
          : cause instanceof Error
            ? cause.message
            : 'Could not complete this request. Please try again.',
      )
    } finally {
      submitting.current = false
      setPending('')
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const email = String(values.get('email') || '').trim()
    const password = String(values.get('password') || '')
    if (mode === 'password' && password !== values.get('confirmPassword')) {
      setError('The passwords do not match. Please enter them again.')
      return
    }
    void request(mode, {
      ...(mode !== 'password' && { email }),
      ...(mode !== 'reset' && { password }),
    })
  }

  return (
    <div className={styles.account}>
      {callbackMessage && <ErrorText message={callbackMessage} />}
      {capability === 'loading' && (
        <p className={styles.status} role="status">
          Loading sign-in options…
        </p>
      )}
      {capability === 'error' && (
        <div className={styles.status} role="alert">
          <p>Account sign-in is temporarily unavailable. Please try again.</p>
          <button className="btn" type="button" onClick={() => setAttempt((value) => value + 1)}>
            Retry sign-in options
          </button>
        </div>
      )}
      {capability === 'disabled' && !children && (
        <p className={styles.status}>
          Account sign-in is not enabled on this installation.{' '}
          <a className="inline-link" href="/">
            Open the studio
          </a>{' '}
          to use an access key or local access.
        </p>
      )}
      {capability === 'enabled' && (
        <>
          <p className="muted">
            {emailEnabled
              ? details.intro
              : accountEntry
                ? 'Continue with your Google account to open a private research workspace.'
                : 'This studio uses Google sign-in. Continue with your Google account; a separate studio password is not needed.'}
          </p>
          {message ? (
            <div className={styles.confirmation} role="status">
              <CheckCircle2 size={22} aria-hidden="true" />
              <h2>Check your email</h2>
              <p>{message}</p>
              <a className="btn" href="/login">
                Back to sign in
              </a>
              <button className="text-action" type="button" onClick={() => setMessage('')}>
                Use another email address
              </button>
            </div>
          ) : (
            <>
              {accountEntry && (
                <>
                  <button
                    className={'btn ' + styles.google}
                    type="button"
                    disabled={!!pending}
                    onClick={() => void request('google')}
                  >
                    {pending === 'google' ? (
                      <LoaderCircle size={18} className="spin" />
                    ) : (
                      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="currentColor"
                          d="M21.6 12.2c0-.7-.1-1.4-.2-2.1H12v4h5.4a4.7 4.7 0 0 1-2 3.1v2.6h3.3c1.9-1.8 2.9-4.4 2.9-7.6ZM12 22c2.7 0 4.9-.9 6.6-2.4l-3.3-2.6c-.9.6-2 1-3.3 1-2.6 0-4.8-1.8-5.6-4.1H3v2.6A10 10 0 0 0 12 22ZM6.4 13.9a6 6 0 0 1 0-3.8V7.5H3a10 10 0 0 0 0 9l3.4-2.6ZM12 6c1.5 0 2.8.5 3.8 1.5l2.8-2.8A9.6 9.6 0 0 0 12 2a10 10 0 0 0-9 5.5l3.4 2.6C7.2 7.8 9.4 6 12 6Z"
                        />
                      </svg>
                    )}
                    Continue with Google
                  </button>
                  {emailEnabled && <div className={styles.divider}>or use email</div>}
                </>
              )}
              {!emailEnabled && <ErrorText message={error} />}
              {emailEnabled && (
                <form ref={form} onSubmit={submit} className={styles.form}>
                  <fieldset disabled={!!pending} className="stack">
                    {mode !== 'password' && (
                      <label className="field">
                        Email address
                        <input
                          name="email"
                          type="email"
                          autoComplete="email"
                          inputMode="email"
                          placeholder="you@example.com"
                          required
                          maxLength={254}
                        />
                      </label>
                    )}
                    {mode !== 'reset' && (
                      <label className="field">
                        {mode === 'password' ? 'New password' : 'Password'}
                        <input
                          name="password"
                          type="password"
                          required
                          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                          minLength={mode === 'login' ? undefined : 8}
                          aria-describedby={mode === 'signup' ? 'password-hint' : undefined}
                        />
                      </label>
                    )}
                    {mode === 'signup' && (
                      <p id="password-hint" className={styles.hint}>
                        Use at least 8 characters.
                      </p>
                    )}
                    {mode === 'password' && (
                      <label className="field">
                        Confirm new password
                        <input
                          name="confirmPassword"
                          type="password"
                          required
                          minLength={8}
                          autoComplete="new-password"
                        />
                      </label>
                    )}
                    <ErrorText message={error} />
                    <button className="btn primary" type="submit">
                      {pending && pending !== 'google' ? 'Please wait…' : details.submit}
                      {pending && pending !== 'google' ? (
                        <LoaderCircle className="spin" size={16} />
                      ) : (
                        <ArrowRight size={16} />
                      )}
                    </button>
                  </fieldset>
                </form>
              )}
              <div className={styles.links}>
                {mode === 'login' ? (
                  <>
                    {emailEnabled && (
                      <a className="inline-link" href="/forgot-password">
                        Forgot password?
                      </a>
                    )}
                    <p>
                      New to Siftwake?{' '}
                      <a className="inline-link" href="/signup">
                        Create an account
                      </a>
                    </p>
                  </>
                ) : (
                  <a className="inline-link" href="/login">
                    {mode === 'signup' ? 'Already have an account? Sign in' : 'Back to sign in'}
                  </a>
                )}
                {emailEnabled && mode === 'password' && (
                  <a className="inline-link" href="/forgot-password">
                    Request a new reset link
                  </a>
                )}
              </div>
            </>
          )}
        </>
      )}
      {children &&
        capability !== 'loading' &&
        (capability === 'enabled' ? (
          <details className={styles.legacy}>
            <summary>Use a studio access key</summary>
            {children}
          </details>
        ) : (
          children
        ))}
      {!children && mode === 'login' && capability === 'enabled' && (
        <p className={styles.links}>
          <a className="inline-link" href="/">
            Use a studio access key
          </a>
        </p>
      )}
    </div>
  )
}
