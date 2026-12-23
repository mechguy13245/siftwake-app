import { expect, test, type Page, type Route } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { blank, date } from '../lib/server/example'
import type { Snapshot } from '../lib/types'

const email = 'researcher@gmail.com'
const password = 'test-only-password'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

function newAccount(): Snapshot {
  const workspace = blank('account-ui-test', {
    name: 'My research',
    country: '',
    question: '',
    competitors: [],
    options: '',
    due: date(7),
  })
  workspace.setupRequired = true
  return {
    user: { name: 'New researcher', role: 'owner', local: false },
    workspace,
    workspaces: [{ id: workspace.id, name: workspace.product.name, demo: false }],
  }
}

async function auth(
  page: Page,
  post: (route: Route) => Promise<unknown>,
  enabled = true,
  emailEnabled = true,
) {
  await page.route('**/api/auth', (route) =>
    route.request().method() === 'GET' ? route.fulfill({ json: { enabled, emailEnabled } }) : post(route),
  )
}

async function signedOut(page: Page, local = false) {
  await page.route('**/api/studio*', (route) =>
    route.fulfill({
      status: 401,
      json: { error: 'Sign in to continue.', local },
    }),
  )
}

test('hosted sign-in shows Google and email, retains invited access, and retries email errors', async ({
  page,
}) => {
  const requests: unknown[] = []
  let authenticated = false
  await page.route('**/api/studio*', (route) =>
    authenticated
      ? route.fulfill({ json: newAccount() })
      : route.fulfill({ status: 401, json: { local: false } }),
  )
  await auth(page, async (route) => {
    requests.push(route.request().postDataJSON())
    if (requests.length === 3) {
      authenticated = true
      return route.fulfill({ json: { ok: true, redirect: '/' } })
    }
    return route.fulfill({ status: 401, json: { error: 'Email or password is incorrect.' } })
  })
  await page.goto('/')
  await expect(button(page, 'Continue with Google')).toBeVisible()
  await expect(page.getByLabel('Access key')).toBeHidden()
  await page.getByText('Use a studio access key', { exact: true }).click()
  await expect(page.getByLabel('Access key')).toBeVisible()
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await button(page, 'Sign in with email').click()
  await expect(page.locator('main').getByRole('alert')).toContainText('Email or password is incorrect')
  await expect(page.getByLabel('Email address')).toHaveValue(email)
  await button(page, 'Sign in with email').click()
  await expect.poll(() => requests.length).toBe(2)
  expect(requests[0]).toEqual({ action: 'login', email, password })
  expect(await page.evaluate(() => Object.entries(localStorage))).toEqual([])
  await expect(page.getByRole('link', { name: 'Create an account', exact: true })).toHaveAttribute(
    'href',
    '/signup',
  )
  await expect(page.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute(
    'href',
    '/forgot-password',
  )
  await button(page, 'Sign in with email').click()
  // A new account starts with website research; customer research setup stays one click away.
  await expect(page.locator('h1')).toHaveText('Overview')
  await expect(page.getByRole('heading', { name: 'See who’s building in your space' })).toBeVisible()
  await expect(button(page, 'Set up customer research')).toBeVisible()
})

test('signed-in visitors open the studio from every account entry', async ({ page }) => {
  await page.route('**/api/studio*', (route) => route.fulfill({ json: newAccount() }))
  let authRequests = 0
  await page.route('**/api/auth', (route) => {
    authRequests++
    return route.abort()
  })
  for (const entry of ['/', '/?entry=signup', '/signup', '/login?message=cancelled']) {
    await page.goto(entry)
    await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible()
    expect(new URL(page.url()).search).toBe('')
    await expect(page.getByRole('heading', { name: /studio sign in|create your account/i })).toHaveCount(0)
  }
  expect(authRequests).toBe(0)
})

test('Gmail signup validates the password and displays a generic confirmation without storing credentials', async ({
  page,
}) => {
  const requests: unknown[] = []
  await auth(page, async (route) => {
    requests.push(route.request().postDataJSON())
    return route.fulfill({ json: { ok: true, message: 'Server confirmation response' } })
  })
  await signedOut(page)
  await page.goto('/signup')
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible()
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password', { exact: true }).fill('short')
  await button(page, 'Create account').click()
  await expect(page.getByLabel('Password', { exact: true })).toBeFocused()
  expect(requests).toHaveLength(0)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await button(page, 'Create account').click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('confirm your email address')
  await expect(page.locator('body')).not.toContainText('Server confirmation response')
  expect(requests).toEqual([{ action: 'signup', email, password }])
  expect(await page.evaluate(() => Object.entries(localStorage))).toEqual([])
  expect(await page.evaluate(() => Object.entries(sessionStorage))).toEqual([])
  await button(page, 'Use another email address').click()
  await expect(page.getByLabel('Email address')).toHaveValue('')
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('')
})

test('Google sign-in follows the provider URL and rejects an invalid response', async ({ page }) => {
  let attempt = 0
  await signedOut(page)
  await auth(
    page,
    async (route) => {
      expect(route.request().postDataJSON()).toEqual({ action: 'google' })
      return route.fulfill({ json: ++attempt === 1 ? {} : { url: 'https://accounts.example.test/continue' } })
    },
    true,
    false,
  )
  await page.route('https://accounts.example.test/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<h1>Test identity provider</h1>',
    }),
  )
  await page.goto('/login')
  await button(page, 'Continue with Google').click()
  await expect(page.locator('main').getByRole('alert')).toContainText('Could not start Google sign-in')
  await button(page, 'Continue with Google').click()
  await expect(page).toHaveURL('https://accounts.example.test/continue')
  await expect(page.getByRole('heading', { name: 'Test identity provider' })).toBeVisible()
})

test('normal Google signup is the default and does not expose email or password forms', async ({ page }) => {
  await signedOut(page)
  await page.route('**/api/auth', (route) => route.fulfill({ json: { enabled: true } }))
  for (const path of ['/', '/login', '/signup']) {
    await page.goto(path)
    await expect(button(page, 'Continue with Google')).toBeVisible()
    await expect(page.getByLabel('Email address')).toHaveCount(0)
    await expect(page.getByLabel('Password', { exact: true })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Forgot password?' })).toHaveCount(0)
    await expect(page.locator('main')).not.toContainText('or use email')
    if (path === '/') {
      await expect(page.getByLabel('Access key')).toBeHidden()
      await page.getByText('Use a studio access key', { exact: true }).click()
      await expect(page.getByLabel('Access key')).toBeVisible()
    }
  }
  for (const path of ['/forgot-password', '/reset-password']) {
    await page.goto(path)
    await expect(page.locator('main')).toContainText('This studio uses Google sign-in')
    await expect(page.locator('form')).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute('href', '/login')
  }
})

test('password recovery is generic, checks matching passwords and preserves expired-link errors', async ({
  page,
}) => {
  const requests: { action: string; email?: string; password?: string }[] = []
  await auth(page, async (route) => {
    const request = route.request().postDataJSON()
    requests.push(request)
    return request.action === 'reset'
      ? route.fulfill({ json: { ok: true, message: 'Provider-specific account information' } })
      : route.fulfill({ status: 401, json: { error: 'This reset link has expired. Request a new link.' } })
  })
  await page.goto('/forgot-password')
  await page.getByLabel('Email address').fill(email)
  await button(page, 'Send reset link').click()
  await expect(page.getByRole('status')).toContainText('If an account can use password recovery')
  await expect(page.locator('body')).not.toContainText('Provider-specific account information')
  expect(requests[0]).toEqual({ action: 'reset', email })
  await page.goto('/reset-password')
  await page.getByLabel('New password', { exact: true }).fill(password)
  await page.getByLabel('Confirm new password').fill('different-password')
  await button(page, 'Save new password').click()
  await expect(page.locator('main').getByRole('alert')).toContainText('passwords do not match')
  expect(requests).toHaveLength(1)
  await page.getByLabel('Confirm new password').fill(password)
  await button(page, 'Save new password').click()
  await expect(page.locator('main').getByRole('alert')).toContainText('reset link has expired')
  expect(requests[1]).toEqual({ action: 'password', password })
})

test('local installation retains key and local access, and callback messages never echo query text', async ({
  page,
}) => {
  await signedOut(page, true)
  await auth(page, async (route) => route.fulfill({ status: 400, json: {} }), false)
  await page.goto('/')
  await expect(page.getByLabel('Access key')).toBeVisible()
  await expect(button(page, 'Open local studio')).toBeVisible()
  await expect(button(page, 'Continue with Google')).toHaveCount(0)
  await page.goto('/login?message=cancelled')
  await expect(page.locator('main').getByRole('alert')).toHaveText(
    'Sign-in was not completed. Please try again.',
  )
  await page.goto('/login?message=untrusted-query-value')
  await expect(page.locator('body')).not.toContainText('untrusted-query-value')
})

test('a new account opens setup before evidence and becomes usable after saving its market and question', async ({
  page,
}) => {
  const data = newAccount()
  const changes: { action: string; product?: Snapshot['workspace']['product'] }[] = []
  await page.route('**/api/studio*', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: data })
    const change = route.request().postDataJSON()
    changes.push(change)
    if (change.action === 'product') {
      data.workspace.product = change.product
      delete data.workspace.setupRequired
      data.workspaces[0].name = change.product.name
      data.workspace.revision++
    }
    return route.fulfill({ json: { data } })
  })
  await page.goto('/#evidence')
  // Customer evidence shows the setup form in place; it never redirects elsewhere.
  const setup = page.getByRole('heading', { name: 'Set up customer research', exact: true })
  await expect(page.locator('h1')).toHaveText('Customer evidence')
  await expect(page).toHaveURL(/#evidence\?workspace=account-ui-test$/)
  await expect(setup).toBeVisible()
  await expect(page.getByLabel('Market code')).toHaveValue('')
  await expect(page.getByLabel('Research question')).toHaveValue('')
  await page.locator('button.nav-item').filter({ hasText: 'Customer evidence' }).click()
  await expect(page.locator('h1')).toHaveText('Customer evidence')
  await expect(setup).toBeVisible()
  await expect(button(page, 'Add evidence')).toHaveCount(0)
  await button(page, 'Start customer research').click()
  expect(changes).toHaveLength(0)
  await page.getByLabel('Product name').fill('Research app')
  await page.getByLabel('Market code').fill('US')
  await page.getByLabel('Research question').fill('What makes onboarding difficult?')
  await button(page, 'Start customer research').click()
  await expect(setup).toHaveCount(0)
  await expect(page.locator('h1')).toHaveText('Customer evidence')
  await expect(page.getByText('No customer feedback yet')).toBeVisible()
  expect(changes).toHaveLength(1)
  expect(changes[0]).toMatchObject({
    action: 'product',
    product: { name: 'Research app', country: 'US', question: 'What makes onboarding difficult?' },
  })
  await expect(button(page, 'Add evidence')).toBeVisible()
  await page.locator('button.nav-item').filter({ hasText: 'Competitors' }).click()
  await expect(page.getByRole('heading', { name: 'Research focus' })).toBeVisible()
})

test('account forms fit small screens and expose accessible labels and controls', async ({ page }) => {
  await signedOut(page)
  test.setTimeout(90000)
  await auth(page, async (route) => route.fulfill({ json: { ok: true } }))
  for (const path of ['/login', '/signup', '/forgot-password', '/reset-password']) {
    await page.goto(path)
    await expect(
      page
        .getByRole('textbox', { name: 'Email address' })
        .or(page.getByLabel('New password', { exact: true })),
    ).toBeVisible()
    for (const width of [320, 390, 768, 1420]) {
      await page.setViewportSize({ width, height: 900 })
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(1)
    }
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect(violations.map((violation) => [violation.id, violation.nodes[0].target])).toEqual([])
  }
})

test('returning to an open tab replaces the previous account snapshot after a Google session change', async ({
  page,
}) => {
  const first = newAccount()
  first.workspace.product.name = 'First private workspace'
  first.workspaces[0].name = first.workspace.product.name
  const next = newAccount()
  next.workspace.id = 'another-account-workspace'
  next.workspace.product.name = 'Second private workspace'
  next.workspaces[0] = { id: next.workspace.id, name: next.workspace.product.name, demo: false }
  next.user.name = 'Another researcher'
  let active = first
  await page.route('**/api/studio*', (route) => {
    const workspace = new URL(route.request().url()).searchParams.get('workspace')
    return workspace && workspace !== active.workspace.id
      ? route.fulfill({ status: 403, json: { error: 'Workspace access denied.' } })
      : route.fulfill({ json: active })
  })
  await page.goto('/')
  await expect(page.locator('.workspace-switch')).toContainText('First private workspace')
  active = next
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(page.locator('.workspace-switch')).toContainText('Second private workspace')
  await expect(page.locator('body')).not.toContainText('First private workspace')
})
