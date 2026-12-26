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
    await expect(card.getByRole('link', { name: `Get started with ${name}` })).toHaveAttribute(
      'href', `/billing/start?plan=${name.toLowerCase()}`,
    )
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
