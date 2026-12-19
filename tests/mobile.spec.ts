import { expect, test, type Locator, type Page } from '@playwright/test'
import { checkedAt, overflow, recordWrites, serve, websiteAccount } from './website-fixtures'

const button = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true })
const longName = 'Continuous Verification Telemetry Platform'

/** The website fixture with long names, addresses and claims that must wrap instead of widening the page. */
function longAccount() {
  const state = websiteAccount()
  const discovery = state.workspace.discovery!
  discovery.profile.category = 'Sensor data infrastructure for hardware validation laboratories'
  discovery.competitors.push({
    name: longName,
    url: 'https://continuous-verification-telemetry-platform-for-validation-labs.example/',
    reason:
      'Continuous-verification-telemetry-platform-for-validation-labs describes rig telemetry, baseline drift alerts and run comparison for validation teams.',
    relationship: 'direct',
    citations: [
      {
        url: 'https://continuous-verification-telemetry-platform-for-validation-labs.example/docs/rig-telemetry-ingestion-and-baselines',
        title: 'Rig telemetry ingestion and baseline documentation for validation laboratories',
      },
    ],
    checkedAt,
  })
  discovery.observations.push({
    id: 'observation-long',
    product: longName,
    kind: 'pricing',
    title: 'Enterprise-validation-laboratory-pricing-requires-an-annual-commitment-and-onboarding',
    detail:
      'The pricing page lists an annual commitment with a mandatory onboarding package for every laboratory.',
    url: 'https://continuous-verification-telemetry-platform-for-validation-labs.example/pricing',
    observedAt: checkedAt,
  })
  discovery.changes.push({
    id: 'change-long',
    product: longName,
    title: 'Baseline drift alerts now cover every connected rig',
    before: 'Drift-alerts-covered-only-the-primary-rig-in-each-laboratory-configuration.',
    after: 'Drift-alerts-cover-every-connected-rig-across-all-laboratory-configurations.',
    url: 'https://continuous-verification-telemetry-platform-for-validation-labs.example/changelog',
    detectedAt: checkedAt,
  })
  return state
}

async function go(page: Page, label: string) {
  await button(page, 'Open navigation').click()
  const sheet = page.getByRole('dialog', { name: 'Navigation', exact: true })
  expect(await overflow(page), 'navigation sheet').toBeLessThanOrEqual(1)
  await sheet.locator('button.nav-item').filter({ hasText: label }).click()
  await expect(page.locator('h1')).toHaveText(label)
}

for (const width of [320, 390]) {
  test(`website research pages and dialogs fit ${width}px without horizontal scrolling`, async ({ page }) => {
    test.setTimeout(60000)
    await page.setViewportSize({ width, height: 740 })
    const writes = recordWrites(page)
    await serve(page, longAccount())
    const fits = async (where: string) => expect(await overflow(page), where).toBeLessThanOrEqual(1)
    await page.goto('/')
    await expect(page.locator('h1')).toHaveText('Overview')
    await fits('Overview summary')
    const views = page.getByRole('group', { name: 'Landscape views' })
    for (const view of ['Updates', 'Product insights', 'Coverage', 'Summary']) {
      await button(views, view).click()
      await fits('Overview ' + view)
    }
    await button(page, 'About this product').click()
    await fits('About this product')
    await button(page, 'Research settings').click()
    await fits('Research settings')

    await go(page, 'Competitors')
    await fits('Competitors')
    await page.getByRole('button', { name: longName, exact: true }).filter({ visible: true }).click()
    await expect(page.getByRole('dialog', { name: longName })).toBeVisible()
    await fits('Competitor profile')
    await page.keyboard.press('Escape')

    await go(page, 'Customer evidence')
    await fits('Customer research setup')
    const setup = page.getByRole('region', { name: 'Set up customer research', exact: true })
    await setup.getByText('More options', { exact: true }).click()
    await button(setup, 'Add competitor').click()
    await fits('Customer research setup with more options')

    await go(page, 'Sources')
    await button(page, 'Details for Reddit feedback').click()
    await expect(button(page, 'Details for Reddit feedback')).toHaveAttribute('aria-expanded', 'true')
    await fits('Sources')

    await go(page, 'Settings')
    await page.getByText('AI evaluations', { exact: true }).click()
    await fits('Settings')

    await page.locator('.mobile-switch').click()
    await button(page.getByRole('dialog'), 'New workspace').click()
    const create = page.getByRole('dialog', { name: 'New workspace', exact: true })
    await create
      .getByLabel('Website', { exact: true })
      .fill('continuous-verification-telemetry-platform.example')
    await button(create, 'Add customer research details (optional)').click()
    await fits('New workspace, website')
    await button(create, 'Set up manually').click()
    await create.getByLabel('Product name').fill('Continuous verification telemetry')
    await fits('New workspace, manual')
    for (const action of ['Cancel', 'Create workspace']) {
      const box = (await button(create, action).boundingBox())!
      expect(box.x, action).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width, action).toBeLessThanOrEqual(width)
    }
    await button(create, 'Cancel').click()
    await expect(create).toHaveCount(0)
    expect(writes).toEqual([])
  })
}

test('on a small phone, picked views and the set-up market field stay clear of the sticky header', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await serve(page, longAccount())
  await page.goto('/')
  await expect(page.locator('h1')).toHaveText('Overview')
  const header = page.locator('header.mobile-nav')
  const clearOfHeader = async (target: Locator, label: string) => {
    await expect(target, label).toBeInViewport()
    const bar = (await header.boundingBox())!
    expect((await target.boundingBox())!.y, label).toBeGreaterThanOrEqual(bar.y + bar.height - 1)
  }
  const views = page.getByRole('group', { name: 'Landscape views' })
  // Narrow screens shorten the tab text; its accessible name stays complete.
  const insights = button(views, 'Product insights')
  await expect(insights).toHaveText(/^insights$/i, { useInnerText: true })
  await expect(insights).toHaveAccessibleName('Product insights')
  for (const view of ['Product insights', 'Coverage', 'Updates', 'Summary']) {
    await button(views, view).click()
    await clearOfHeader(views, view + ' view tabs')
  }
  await button(page, 'Set up customer research').click()
  const market = page.locator('input[name="country"]')
  await expect(market).toBeFocused()
  await clearOfHeader(market, 'Market field')
})

test('on a phone a warning toast docks at the bottom with its first sentence and More', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const state = websiteAccount()
  await serve(page, state, async (route) => {
    const discovery = state.workspace.discovery!
    discovery.status = 'partial'
    discovery.error = 'One competitor page could not be read. It is not counted as a change.'
    state.workspace.revision++
    return route.fulfill({ json: { data: state, message: discovery.error } })
  })
  await page.goto('/')
  await button(page, 'Check for changes').click()
  const toast = page.locator('.toast')
  await expect(toast).toHaveAttribute('data-tone', 'warning')
  await toast.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)))
  const box = (await toast.boundingBox())!
  expect(844 - (box.y + box.height), 'gap below the toast').toBeLessThanOrEqual(16)
  expect(box.x, 'left inset').toBeLessThanOrEqual(13)
  expect(390 - (box.x + box.width), 'right inset').toBeLessThanOrEqual(13)
  // The live region keeps the whole message; only the first sentence takes space until expanded.
  await expect(toast).toHaveAttribute('role', 'status')
  await expect(toast).toContainText('One competitor page could not be read. It is not counted as a change.')
  const rest = toast.getByText('It is not counted as a change.', { exact: true })
  const width = () => rest.evaluate((el) => el.getBoundingClientRect().width)
  expect(await width()).toBeLessThanOrEqual(1)
  const more = button(toast, 'More')
  await expect(more).toHaveAttribute('aria-expanded', 'false')
  await more.click()
  await expect(button(toast, 'Less')).toHaveAttribute('aria-expanded', 'true')
  expect(await width()).toBeGreaterThan(1)
  await button(toast, 'Dismiss message').click()
  await expect(toast).toHaveCount(0)
})
