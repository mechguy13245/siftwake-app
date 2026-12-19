import { expect, test, type Locator, type Page } from '@playwright/test'
import { serve, websiteAccount } from './website-fixtures'

const button = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true })

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

/** At least 44px tall, the minimum comfortable touch target, and optionally a minimum width. */
async function expectTarget(target: Locator, label: string, width = 0) {
  await target.scrollIntoViewIfNeeded()
  const box = (await target.boundingBox())!
  expect(box.height, label + ' height').toBeGreaterThanOrEqual(44)
  expect(box.width, label + ' width').toBeGreaterThanOrEqual(width)
}
const square = 44

async function go(page: Page, label: string) {
  await button(page, 'Open navigation').tap()
  await page
    .getByRole('dialog', { name: 'Navigation', exact: true })
    .locator('button.nav-item')
    .filter({ hasText: label })
    .tap()
  await expect(page.locator('h1')).toHaveText(label)
}

test('website research controls are 44px touch targets on a phone', async ({ page }) => {
  await serve(page, websiteAccount())
  await page.goto('/')
  await expect(page.locator('h1')).toHaveText('Overview')
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true)
  await expectTarget(button(page, 'Open navigation'), 'Open navigation', square)
  await expectTarget(button(page, 'Check for changes'), 'Check for changes')
  await expectTarget(button(page, 'About this product'), 'About this product')
  await expectTarget(
    button(page.getByRole('group', { name: 'Landscape views' }), 'Summary'),
    'Landscape view',
  )

  await button(page, 'Open navigation').tap()
  const sheet = page.getByRole('dialog', { name: 'Navigation', exact: true })
  await expectTarget(sheet.locator('button.nav-item').first(), 'Navigation item')
  await expectTarget(button(sheet, 'Close dialog'), 'Close navigation', square)
  await button(sheet, 'Close dialog').tap()

  await go(page, 'Competitors')
  await expectTarget(button(page.getByRole('group', { name: 'Show competitors' }), 'All 3'), 'Filter')
  await expectTarget(button(page, 'Manage research'), 'Manage research')

  await go(page, 'Customer evidence')
  const setup = page.getByRole('region', { name: 'Set up customer research', exact: true })
  await expectTarget(setup.getByLabel('Market code'), 'Market')
  await expectTarget(button(setup, 'Start customer research'), 'Start customer research')

  await go(page, 'Sources')
  await expectTarget(button(page, 'Details for Reddit feedback'), 'Coverage details')
  await expectTarget(page.getByRole('link', { name: 'Manage monitoring' }), 'Manage monitoring')

  await go(page, 'Settings')
  await expectTarget(
    page.getByRole('region', { name: 'AI evaluations' }).locator('summary').first(),
    'AI evaluations',
  )

  await page.locator('.mobile-switch').tap()
  await button(page.getByRole('dialog'), 'New workspace').tap()
  const create = page.getByRole('dialog', { name: 'New workspace', exact: true })
  await expectTarget(create.getByLabel('Website', { exact: true }), 'Website')
  await expectTarget(button(create, 'Set up manually'), 'Set up manually')
  await expectTarget(button(create, 'Close dialog'), 'Close dialog', square)
})

test('customer research controls are 44px touch targets on a phone', async ({ page }) => {
  await page.goto('/#report')
  await expect(page.locator('h1')).toHaveText('Decision brief', { timeout: 25000 })
  const chart = page.getByRole('region', { name: 'Evidence volume over time' })
  // Chart bars stay full height for touch; at 24px wide all 14 periods fit a phone without scrolling.
  await expectTarget(chart.locator('.period:enabled').last(), 'Chart period', 24)
  expect(
    await chart.locator('.chart-scroll').evaluate((plot) => plot.scrollWidth - plot.clientWidth),
  ).toBeLessThanOrEqual(1)
  await expectTarget(chart.getByRole('button', { name: /Filter chart by/ }).first(), 'Chart legend')
  await expectTarget(chart.getByLabel('Chart period'), 'Chart period select')
  await expectTarget(button(page, 'Review finding'), 'Review finding')

  await go(page, 'Customer evidence')
  await expectTarget(page.getByRole('searchbox'), 'Search evidence')
  await expectTarget(page.getByLabel('All products'), 'Product filter')
  await expectTarget(button(page, 'Add evidence'), 'Add evidence')

  // Earlier suites may have logged sample decisions; either the log filter or the empty state's action shows.
  await go(page, 'Decisions')
  await expectTarget(page.getByLabel('Decision status').or(button(page, 'Open brief')), 'Decisions control')
})
