import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const plans = [
  ['Starter', '$99'],
  ['Business', '$499'],
  ['Enterprise', '$999'],
] as const

test('public pricing is readable without a studio session or private workspace request', async ({ page }) => {
  const apiRequests: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) apiRequests.push(request.url())
  })
  await page.goto('/pricing')
  await expect(page).toHaveTitle('Pricing · Siftwake')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pricing')
  for (const [name, price] of plans) {
    const card = page.getByRole('article', { name: name + ' plan' })
    await expect(card).toContainText(price)
    await expect(card).toContainText('USD / month')
    await expect(card.getByRole('button', { name: `Choose ${name}` })).toBeEnabled()
  }
  await expect(page.getByRole('article', { name: 'Business plan' })).toContainText('Recommended')
  await expect(page.getByRole('button', { name: 'Buy credits' })).toHaveCount(0)
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate(() => document.fonts.ready)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
      1,
    )
  }
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations).toEqual([])
  expect(apiRequests).toEqual([])
  await expect(page.getByRole('link', { name: 'Open studio' })).toHaveAttribute('href', '/')
})

test('in-app pricing preserves the workspace and is discoverable after sign-out', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('h1')).toHaveText('Overview', { timeout: 25000 })
  const workspace = await page.locator('.workspace-switch').innerText()
  const writes: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST') writes.push(request.url())
  })
  await page.getByRole('navigation', { name: 'Studio' }).getByRole('button', { name: 'Pricing' }).click()
  await expect(page.locator('h1')).toHaveText('Pricing')
  await expect(page).toHaveURL(/#pricing\?workspace=/)
  for (const [name, price] of plans) {
    await expect(page.getByRole('article', { name: name + ' plan' })).toContainText(price)
  }
  await page.reload()
  await expect(page.locator('h1')).toHaveText('Pricing')
  await expect(page.locator('.workspace-switch')).toHaveText(workspace)
  expect(writes).toEqual([])
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.locator('h1')).toHaveText('Studio sign in')
  await page.getByRole('link', { name: 'View pricing' }).click()
  await expect(page).toHaveURL(/\/pricing$/)
  await expect(page.getByRole('article')).toHaveCount(3)
})

test('public review resources are readable without a studio session', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  try {
    await page.goto(new URL('/', test.info().project.use.baseURL).href)
    await expect(page.getByRole('link', { name: 'Sample brief' })).toBeVisible()
    await page.getByRole('link', { name: 'Sample brief' }).click()
    await expect(page.getByRole('heading', { name: 'Sample research brief' })).toBeVisible()
    await expect(page.getByText('Fictional VidLash interview')).toBeVisible()
    await expect(page.getByText(/MiniLM embedding model/)).toBeVisible()
    await page.getByRole('link', { name: 'Pricing and credit terms' }).click()
    await expect(page.getByText(/Credits can’t be spent yet/)).toBeVisible()
    const packs = page.getByRole('list', { name: 'One-time credit packs' })
    await expect(packs).toContainText('50,000 credits for $2,999 USD')
    await expect(packs).toContainText('100,000 credits for $4,999 USD ($4,998 at checkout before tax)')
    for (const [label, heading] of [
      ['Terms and acceptable use', 'Terms and acceptable use'],
      ['Privacy', 'Privacy policy'],
      ['Refunds and cancellation', 'Refunds and cancellation'],
    ]) {
      await page.getByRole('link', { name: label, exact: true }).click()
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
    }
  } finally {
    await context.close()
  }
})

test('saved links do not pay on load and direct purchases require a paid plan', async ({ page, request }) => {
  for (const id of ['100', '500', '1000', '10000', '50000-2999', '100000-4998']) {
    await page.goto(`/billing/start?plan=credit-${id}`)
    await expect(page).toHaveURL(/\/#pricing/)
    const response = await request.post('/api/billing/checkout', { data: { planId: `credit-${id}` } })
    const retired = Number(id) <= 1000
    expect(response.status()).toBe(retired ? 400 : 403)
    expect((await response.json()).code).toBe(retired ? 'unknown_plan' : 'active_plan_required')
  }
})

test('a plan opens checkout directly and duplicate clicks share a single request', async ({ page }) => {
  const posts: string[] = []
  await page.route('**/api/billing/checkout', async route => {
    posts.push(route.request().postDataJSON().planId)
    await route.fulfill({ status: 201, json: { url: new URL('/test-payment', route.request().url()).href } })
  })
  await page.route('**/test-payment', route => route.fulfill({ body: 'Test checkout' }))
  await page.goto('/pricing')
  await page.getByRole('button', { name: 'Choose Business' }).evaluate((button: HTMLButtonElement) => {
    button.click()
    button.click()
  })
  await expect(page).toHaveURL(/\/test-payment$/)
  await page.goBack()
  await page.reload()
  expect(posts).toEqual(['business'])
})

const subscriber = {
  signedIn: true,
  creditBalance: 500,
  current: { planId: 'starter', planName: 'Starter', endsAt: '2027-01-24T00:00:00Z' },
}

test('subscribers see pack totals and one click starts one checkout, even on double click', async ({ page }) => {
  const posts: string[] = []
  await page.route('**/api/billing/status', route => route.fulfill({ json: {
    ...subscriber, checkoutAvailable: true, creditPackIds: ['credit-10000', 'credit-50000-2999', 'credit-100000-4998'],
  } }))
  await page.route('**/api/billing/summary', route => route.fulfill({ json: subscriber }))
  await page.route('**/api/billing/checkout', async route => {
    posts.push(route.request().postDataJSON().planId)
    await route.fulfill({ status: 201, json: { url: new URL('/test-payment', route.request().url()).href } })
  })
  await page.route('**/test-payment', route => route.fulfill({ body: 'Test checkout' }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Buy credits' }).click()
  const balance = page.getByRole('region', { name: 'Credit balance' })
  await expect(balance).toContainText('500 credits')
  await expect(balance).toContainText('Credits can’t be spent yet')
  await expect(page.getByRole('button', { name: /^Choose / })).toHaveCount(0)
  await expect(page.getByText('Current plan', { exact: true })).toBeVisible()
  for (const [price, credits, total] of [['999', '10,000', '10,500'], ['2,999', '50,000', '50,500']]) {
    await expect(page.getByRole('button', { name: 'Buy for $' + price + ', ' + credits + ' credits' })).toBeEnabled()
    await expect(page.getByText(total + ' credits after purchase', { exact: true })).toBeVisible()
  }
  const largest = page.getByRole('article', { name: '100,000 credits' })
  await expect(largest).toContainText('$4,999 USD · Pay $4,998 at checkout before tax')
  await largest.getByRole('button', { name: 'Buy now, 100,000 credits' }).evaluate((button: HTMLButtonElement) => {
    button.click()
    button.click()
  })
  await expect(page).toHaveURL(/\/test-payment$/)
  await page.goBack()
  await page.reload()
  expect(posts).toEqual(['credit-100000-4998'])
})

test('an unavailable gateway leaves prices and balance visible without a purchase action', async ({ page }) => {
  await page.route('**/api/billing/status', route => route.fulfill({ json: { ...subscriber, checkoutAvailable: false } }))
  await page.goto('/#pricing')
  await expect(page.getByText(/Checkout is temporarily unavailable/)).toBeVisible()
  await expect(page.getByRole('article', { name: '10,000 credits' })).toContainText('$999 USD')
  await expect(page.getByRole('button', { name: /^Buy (for|now)/ })).toHaveCount(0)
})

test('payments under review have a support path and no duplicate payment action', async ({ page }) => {
  await page.route('**/api/billing/checkout?*', route => route.fulfill({ json: { status: 'review', planId: 'credit-100' } }))
  await page.goto('/billing/return?checkout=test')
  await expect(page.getByRole('heading', { name: 'Payment under review' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Billing support' })).toHaveAttribute('href', 'mailto:team@helion.agency')
  await expect(page.getByText(/Please don’t pay again/)).toBeVisible()
})

test('dismissing stop renewal keeps Manage billing available without cancelling', async ({ page }) => {
  const methods: string[] = []
  await page.route('**/api/billing/status', route => route.fulfill({ json: { ...subscriber, canManage: true } }))
  await page.route('**/api/billing/portal', route => {
    methods.push(route.request().method())
    return route.fulfill({ json: { stopRenewal: true, subscriptionId: 'sub_Fixture' } })
  })
  await page.goto('/#pricing')
  const manage = page.getByRole('button', { name: 'Manage billing' })
  const dismissed = page.waitForEvent('dialog').then(dialog => dialog.dismiss())
  await Promise.all([dismissed, manage.click()])
  await expect(manage).toBeEnabled()
  expect(methods).toEqual(['POST'])
})

test('subscribers can reach Manage billing from an existing-plan checkout error', async ({ page }) => {
  await page.route('**/api/billing/status', route => route.fulfill({ json: { ...subscriber, canManage: true } }))
  await page.route('**/api/billing/checkout', route => route.fulfill({
    status: 409, json: { code: 'already_subscribed', error: 'Existing subscription' },
  }))
  await page.goto('/billing/start?plan=starter')
  await page.getByRole('link', { name: 'Go to billing' }).click()
  await expect(page.getByRole('button', { name: 'Manage billing' })).toBeEnabled()
})
