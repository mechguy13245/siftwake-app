import { expect, test, type Locator, type Page } from '@playwright/test'
import type { Snapshot } from '../lib/types'
import { checkedAt, recordWrites, research, serve, websiteAccount, workspaceId } from './website-fixtures'

const button = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true })
const views = (page: Page) => page.getByRole('group', { name: 'Landscape views' })
const results = (page: Page) => page.getByRole('region', { name: 'Landscape results' })
// Observation dates as the cards print them (UTC).
const printed: Record<string, string> = {
  [checkedAt]: 'Dec 19, 2026',
  '2026-12-18T09:00:00.000Z': 'Dec 18, 2026',
}

async function open(page: Page, state: Snapshot) {
  await serve(page, state)
  await page.goto('/')
  await expect(page.locator('h1')).toHaveText('Overview')
  await expect(page.getByRole('heading', { name: 'Xpectra', exact: true })).toBeVisible()
}

/** A website observation card must name itself a vendor claim and show when it was observed. */
async function expectVendorClaims(root: Locator, expected: number) {
  const observations = research().observations
  const cards = root
    .locator('article')
    .filter({ has: root.page().getByRole('link', { name: /^View source for / }) })
  await expect(cards).toHaveCount(expected)
  for (const card of await cards.all()) {
    const title = (await card.getByRole('heading').innerText()).trim()
    const observation = observations.find((item) => item.title === title)!
    await expect(card).toContainText('Vendor claim · ' + printed[observation.observedAt])
    await expect(card.locator('time')).toHaveAttribute('datetime', observation.observedAt)
    await expect(card.getByRole('link', { name: 'View source for ' + title })).toHaveAttribute(
      'href',
      observation.url,
    )
    // The stored "Vendor claim observed <date>:" prefix is replaced by the visible label and date.
    await expect(card).not.toContainText('Vendor claim observed')
  }
}

test('landscape views switch in place with aria-pressed and move focus to the results', async ({ page }) => {
  const writes = recordWrites(page)
  await open(page, websiteAccount())
  // The app has a Competitors page, so the dashboard does not repeat it as a view.
  await expect(views(page).getByRole('button')).toHaveText([
    'Summary',
    'Updates',
    'Product insights',
    'Coverage',
  ])
  const firstHeading = {
    Summary: /^Competitors 3$/,
    Updates: /^What changed 1$/,
    'Product insights': /^Product insights 5$/,
    Coverage: /^Source coverage$/,
  }
  await expect(button(views(page), 'Summary')).toHaveAttribute('aria-pressed', 'true')
  for (const name of ['Updates', 'Product insights', 'Coverage', 'Summary'] as const) {
    await button(views(page), name).click()
    for (const other of Object.keys(firstHeading))
      await expect(button(views(page), other)).toHaveAttribute('aria-pressed', String(other === name))
    await expect(results(page)).toBeFocused()
    await expect(results(page).getByRole('heading', { level: 3 }).first()).toHaveText(firstHeading[name])
  }
  expect(writes).toEqual([])
})

test('every website observation is labelled as a dated vendor claim with its source', async ({ page }) => {
  const writes = recordWrites(page)
  await open(page, websiteAccount())
  // The summary previews competitor claims before your own product's.
  const preview = page.getByRole('region', { name: 'Worth a closer look' })
  await expectVendorClaims(preview, 2)
  await expect(preview.getByRole('heading')).toHaveText([
    'Worth a closer look',
    'Pricing requires a sales conversation',
    'Built for hardware validation teams',
  ])
  await expect(preview).toContainText('The pricing page asks visitors to contact sales.')
  await button(views(page), 'Product insights').click()
  await expectVendorClaims(results(page), 5)
  // Groups follow the research order of competitors; your own product comes last.
  await expect(results(page).getByRole('heading', { level: 4 })).toHaveText([
    'Signal Archive',
    'Trace Harbor',
    'Xpectra',
  ])
  expect(writes).toEqual([])
})

test('insight filters offer only the kinds present and clear in one step', async ({ page }) => {
  const writes = recordWrites(page)
  await open(page, websiteAccount())
  await button(views(page), 'Product insights').click()
  const type = page.getByLabel('Filter insights by type')
  const product = page.getByLabel('Filter insights by product')
  const cards = results(page).locator('article')
  await expect(type.locator('option')).toHaveText(['All types', 'Positioning', 'Pricing', 'Feature'])
  await expect(product.locator('option')).toHaveText([
    'All products',
    'Signal Archive',
    'Trace Harbor',
    'Xpectra',
  ])
  await expect(button(results(page), 'Clear filters')).toHaveCount(0)
  await type.selectOption({ label: 'Feature' })
  await expect(cards).toHaveCount(3)
  await expect(results(page)).toContainText('3 of 5 insights')
  await product.selectOption('Trace Harbor')
  await expect(cards).toHaveCount(0)
  await expect(results(page).getByRole('heading', { name: 'No insights match these filters' })).toBeVisible()
  await button(results(page), 'Clear filters').click()
  await expect(cards).toHaveCount(5)
  await expect(type).toHaveValue('all')
  await expect(product).toHaveValue('all')
  await expect(button(results(page), 'Clear filters')).toHaveCount(0)
  expect(writes).toEqual([])
})

test('coverage keeps Reddit and Meta ads visibly not connected on the Overview and Sources', async ({
  page,
}) => {
  const writes = recordWrites(page)
  await open(page, websiteAccount())
  const strip = page.getByRole('button', { name: /^Coverage Websites/ })
  for (const source of [
    'Websites Active',
    'Web search Active',
    'Reddit Not connected',
    'Meta ads Not connected',
  ])
    await expect(strip).toContainText(source)
  await strip.click()
  await expect(button(views(page), 'Coverage')).toHaveAttribute('aria-pressed', 'true')
  for (const [label, link, detail] of [
    ['Reddit feedback', 'Search Reddit', 'No Reddit feedback has been collected.'],
    ['Meta ads', 'Open Meta Ad Library', 'No Meta ads have been collected.'],
  ]) {
    const card = results(page)
      .locator('article')
      .filter({ has: page.getByRole('heading', { name: label, exact: true }) })
    await expect(card).toContainText('Not connected')
    await expect(card).toContainText(detail)
    await expect(card).toContainText('Open public searches · results are not imported')
    await expect(card.getByRole('link', { name: link })).toHaveAttribute('target', '_blank')
  }
  await button(results(page), 'Manage sources').click()
  await expect(page.locator('h1')).toHaveText('Sources')
  const monitoring = page.getByRole('region', { name: 'Website monitoring' })
  for (const label of ['Reddit feedback', 'Meta ads'])
    await expect(monitoring.getByRole('listitem').filter({ hasText: label })).toContainText('Not connected')
  expect(writes).toEqual([])
})

test('check history lists real searches and checks for owners only', async ({ page }) => {
  const writes = recordWrites(page)
  const state = websiteAccount()
  await open(page, state)
  await button(page.getByRole('region', { name: 'Latest updates' }), 'View all updates').click()
  await expect(button(views(page), 'Updates')).toHaveAttribute('aria-pressed', 'true')
  const history = page.getByRole('region', { name: 'Check history' })
  // Synthetic evaluation runs never appear; failed or partial reads are not counted as changes.
  const runs = history.getByRole('listitem')
  await expect(runs).toHaveCount(2)
  await expect(runs.nth(0)).toContainText('Website check')
  await expect(runs.nth(0)).toContainText('Partial')
  await expect(runs.nth(0)).toContainText('Unread pages not counted as changes · Reading monitored pages')
  await expect(runs.nth(0).locator('code')).toHaveText('read_failed')
  await expect(runs.nth(1)).toContainText('Competitor search')
  await expect(runs.nth(1)).toContainText('Completed')

  // Analysts never see run diagnostics, even if a snapshot carried them.
  state.user.role = 'analyst'
  await page.reload()
  await button(views(page), 'Updates').click()
  await expect(history.getByRole('listitem')).toHaveCount(0)
  await expect(history).not.toContainText('Unread pages not counted as changes')
  await expect(history).not.toContainText('Completed')
  await expect(history).toContainText('Latest website check')

  // Without recorded changes the latest-updates panel offers the history instead.
  state.workspace.discovery!.changes = []
  await page.reload()
  const latest = page.getByRole('region', { name: 'Latest updates' })
  await expect(latest).toContainText('No changes recorded yet.')
  await button(latest, 'Check history').click()
  await expect(button(views(page), 'Updates')).toHaveAttribute('aria-pressed', 'true')
  await expect(history).toBeVisible()
  expect(writes).toEqual([])
})

test('count tiles open what they count and the hero disclosures stay exclusive', async ({ page }) => {
  const writes = recordWrites(page)
  await open(page, websiteAccount())
  await page.getByRole('button', { name: /^1 Website changes/ }).click()
  await expect(button(views(page), 'Updates')).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: /^5 Product insights Vendor claims · 3 products/ }).click()
  await expect(button(views(page), 'Product insights')).toHaveAttribute('aria-pressed', 'true')

  const about = button(page, 'About this product')
  const settings = button(page, 'Research settings')
  await expect(about).toHaveAttribute('aria-expanded', 'false')
  await expect(settings).toHaveAttribute('aria-expanded', 'false')
  await about.click()
  await expect(about).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByText('A fixture product that stores and compares hardware test data.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Xpectra product page' })).toHaveAttribute(
    'href',
    'https://xpectraflow.com/product',
  )
  await settings.click()
  await expect(settings).toHaveAttribute('aria-expanded', 'true')
  await expect(about).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByLabel('Your website')).toHaveValue('https://xpectraflow.com/')
  await expect(page.getByText('A fixture product that stores and compares hardware test data.')).toHaveCount(
    0,
  )
  await settings.click()
  await expect(settings).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByLabel('Your website')).toHaveCount(0)

  await page.getByRole('button', { name: /^3 Competitors 2 direct · 1 adjacent/ }).click()
  await expect(page.locator('h1')).toHaveText('Competitors')
  await expect(page).toHaveURL(new RegExp('#watchlist\\?workspace=' + workspaceId + '$'))
  await page.goBack()
  await expect(page.locator('h1')).toHaveText('Overview')
  await button(page, 'View all competitors').click()
  await expect(page.locator('h1')).toHaveText('Competitors')
  expect(writes).toEqual([])
})
