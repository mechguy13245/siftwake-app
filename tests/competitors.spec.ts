import { expect, test, type Locator, type Page } from '@playwright/test'
import type { Snapshot } from '../lib/types'
import {
  baselineAt,
  checkedAt,
  citations,
  reasons,
  record,
  recordWrites,
  research,
  serve,
  websiteAccount,
  workspaceId,
} from './website-fixtures'

const button = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true })
// Phones swap the matrix for cards; both stay in the DOM, so pick the copy on screen.
const product = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).filter({ visible: true })

// The value paired with a term in a description list.
const fact = (root: Locator, term: string) =>
  root.locator('dt', { hasText: term }).locator('xpath=following-sibling::dd[1]')
const matrix = (page: Page) => page.getByRole('table', { name: /^Competitor comparison/ })
const row = (page: Page, name: string) => matrix(page).locator('tbody tr').filter({ hasText: name })

async function open(page: Page, state: Snapshot) {
  await serve(page, state)
  await page.goto('/#watchlist')
  await expect(page.locator('h1')).toHaveText('Competitors')
}

/** Tabs past the last control and checks focus never reaches the page behind the dialog. */
async function expectFocusTrapped(page: Page, dialog: Locator) {
  expect(await dialog.evaluate((element) => element.matches(':modal'))).toBe(true)
  const stops = await dialog.evaluate(
    (element) => element.querySelectorAll('a[href], button:not(:disabled), [tabindex="0"]').length,
  )
  const visited: string[] = []
  for (let i = 0; i < stops + 3; i++) {
    await page.keyboard.press('Tab')
    const where = await dialog.evaluate((element) => {
      const active = document.activeElement
      if (!active || active === document.body) return 'document'
      if (!element.contains(active)) return 'outside: ' + active.outerHTML.slice(0, 120)
      return [...element.querySelectorAll('*')].indexOf(active).toString()
    })
    expect(where).not.toMatch(/^outside/)
    if (where !== 'document') visited.push(where)
  }
  // Focus wrapped around inside the dialog instead of leaving it.
  expect(new Set(visited).size).toBeLessThan(visited.length)
}

test('website research lists every competitor in a direct-first comparison of vendor claims', async ({
  page,
}) => {
  const writes = recordWrites(page)
  await open(page, websiteAccount())
  await expect(matrix(page)).toHaveAccessibleName(
    'Competitor comparison. Positioning, pricing and features are vendor claims from public websites.',
  )
  await expect(matrix(page).locator('thead th')).toHaveText([
    'Product',
    'Relationship',
    'Vendor claims',
    'Latest change',
    'Website check',
    'Positioning',
    'Pricing',
    'Features',
  ])
  // Your product first, then direct competitors, then adjacent ones, whatever the research order.
  const names = matrix(page).getByRole('rowheader').getByRole('button')
  await expect(names).toHaveText(['Xpectra', 'Signal Archive', 'Trace Harbor', 'Bench Ledger'])
  await expect(row(page, 'Xpectra')).toContainText('Your product')
  await expect(row(page, 'Xpectra')).toContainText('Streams sensor data to the cloud')
  // Research saved before own-site results existed only knows when the last run was.
  await expect(row(page, 'Xpectra').getByRole('cell').last()).toContainText('Last check')
  const signal = row(page, 'Signal Archive').getByRole('cell')
  await expect(signal.nth(0)).toHaveText('Direct')
  await expect(signal.nth(1)).toHaveText('Not observed')
  await expect(signal.nth(2)).toContainText('Pricing requires a sales conversation')
  await expect(signal.nth(2).locator('time')).toHaveAttribute('datetime', checkedAt)
  // Each cell shows the newest claim and counts the rest; the profile lists every claim.
  await expect(signal.nth(3)).toContainText('Compares test runs side by side')
  await expect(signal.nth(3)).not.toContainText('Exports runs as CSV')
  await expect(signal.nth(3)).toContainText('2 features')
  await expect(signal.nth(4)).toContainText('New comparison feature')
  await expect(signal.nth(5)).toContainText('Checked')
  // Claim cells quote what the vendor says, not only the title, without the stored attribution prefix.
  await expect(signal.nth(2)).toContainText('The pricing page asks visitors to contact sales.')
  await expect(signal.nth(3)).toContainText('The product page shows several runs on one chart.')
  await expect(matrix(page)).not.toContainText('Vendor claim observed')
  await expect(row(page, 'Trace Harbor').getByRole('cell').nth(1)).toContainText(
    'Built for hardware validation teams',
  )
  await expect(row(page, 'Trace Harbor').getByRole('cell').nth(4)).toHaveText('No changes')
  // A failed page read stays visible but is never presented as a fresh check.
  const bench = row(page, 'Bench Ledger').getByRole('cell')
  await expect(bench.nth(0)).toHaveText('Adjacent')
  await expect(bench.nth(5)).toContainText('Page unavailable')
  await expect(bench.nth(5)).toContainText('Last read')
  await expect(bench.nth(5)).not.toContainText('Checked')

  const show = page.getByRole('group', { name: 'Show competitors' })
  const all = button(show, 'All 3'),
    direct = button(show, 'Direct 2'),
    adjacent = button(show, 'Adjacent 1')
  const controlled = page.locator('[id="' + (await all.getAttribute('aria-controls')) + '"]')
  await expect(controlled.getByRole('table')).toBeVisible()
  await expect(all).toHaveAttribute('aria-pressed', 'true')
  await direct.click()
  await expect(direct).toHaveAttribute('aria-pressed', 'true')
  await expect(all).toHaveAttribute('aria-pressed', 'false')
  await expect(names).toHaveText(['Xpectra', 'Signal Archive', 'Trace Harbor'])
  await adjacent.click()
  await expect(adjacent).toHaveAttribute('aria-pressed', 'true')
  await expect(names).toHaveText(['Xpectra', 'Bench Ledger'])
  await all.click()
  await expect(names).toHaveCount(4)

  const summary = page.getByRole('region', { name: 'Competitor summary' })
  await expect(summary).toContainText('Enabled')
  await expect(summary.locator('time').first()).toHaveAttribute('datetime', checkedAt)
  await expect(page.getByText(/Reddit and Meta ads are not connected\./)).toBeVisible()
  await expect(page.getByText(/AI research suggestions from public websites and web search/)).toBeVisible()
  await button(page, 'Source coverage').click()
  await expect(page.locator('h1')).toHaveText('Sources')
  expect(writes).toEqual([])
})

test('the comparison trims long claims and lead-ins; the profile keeps every claim whole', async ({
  page,
}) => {
  const state = websiteAccount()
  const discovery = state.workspace.discovery!
  const long =
    'The home page says validation teams run thousands of rig tests every week and need every run traced back to its firmware build, fixture and operator.'
  discovery.observations.find((o) => o.id === 'observation-positioning')!.detail = long
  // 88 characters once "Vendor says" goes: short enough to stay whole.
  const pricing =
    'Vendor says plans start at $49 per seat per month, billed annually, with a free trial for new teams.'
  // Reporting verbs go entirely; descriptive verbs keep their meaning without "Vendor".
  const describes = 'Vendor describes itself as the archive for every hardware test run.'
  discovery.observations.push({
    id: 'observation-signal-positioning',
    product: 'Signal Archive',
    kind: 'positioning',
    title: 'The archive for hardware test runs',
    detail: describes,
    url: 'https://signal-archive.example/',
    observedAt: checkedAt,
  })
  discovery.observations.push({
    id: 'observation-bench-pricing',
    product: 'Bench Ledger',
    kind: 'pricing',
    title: 'Per-seat pricing with a free trial',
    detail: pricing,
    url: 'https://bench-ledger.example/pricing',
    observedAt: checkedAt,
  })
  await open(page, state)
  // Longer claims are cut at a word near 80 characters.
  const positioning = row(page, 'Trace Harbor').getByRole('cell').nth(1)
  await expect(positioning).toContainText('Built for hardware validation teams')
  await expect(positioning).toContainText(
    'The home page says validation teams run thousands of rig tests every week and…',
  )
  await expect(positioning).not.toContainText('need every run')
  const price = row(page, 'Bench Ledger').getByRole('cell').nth(2)
  await expect(price).toContainText(
    'Plans start at $49 per seat per month, billed annually, with a free trial for new teams.',
  )
  await expect(price).not.toContainText('Vendor says')
  const signalPositioning = row(page, 'Signal Archive').getByRole('cell').nth(1)
  await expect(signalPositioning).toContainText(
    'Describes itself as the archive for every hardware test run.',
  )
  await expect(signalPositioning).not.toContainText('Vendor describes')
  await product(page, 'Trace Harbor').click()
  const profile = page.getByRole('dialog', { name: 'Trace Harbor', exact: true })
  await expect(profile.getByText(long, { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await product(page, 'Bench Ledger').click()
  await expect(
    page.getByRole('dialog', { name: 'Bench Ledger', exact: true }).getByText(pricing, { exact: true }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await product(page, 'Signal Archive').click()
  await expect(
    page.getByRole('dialog', { name: 'Signal Archive', exact: true }).getByText(describes, { exact: true }),
  ).toBeVisible()
})

test('your own product shows its latest website check like any competitor', async ({ page }) => {
  const state = websiteAccount()
  const profile = state.workspace.discovery!.profile
  profile.checkedAt = baselineAt
  profile.error = 'The home page did not respond.'
  await open(page, state)
  const own = row(page, 'Xpectra').getByRole('cell').last()
  await expect(own).toContainText('Page unavailable')
  await expect(own).toContainText('Last read')
  await expect(own).not.toContainText('Checked')
  await expect(own.locator('time')).toHaveAttribute('datetime', baselineAt)
  await product(page, 'Xpectra').click()
  const dialog = page.getByRole('dialog', { name: 'Xpectra', exact: true })
  await expect(dialog).toContainText('Website check: The home page did not respond.')
  await expect(dialog).toContainText('Page unavailable')
  await page.keyboard.press('Escape')
  // A later successful read replaces the failure.
  delete profile.error
  profile.checkedAt = checkedAt
  await page.reload()
  await expect(own).toContainText('Checked')
  await expect(own).not.toContainText('Page unavailable')
  await expect(own.locator('time')).toHaveAttribute('datetime', checkedAt)
})

test('a competitor profile shows the full cited research, traps focus and returns focus to its opener', async ({
  page,
}) => {
  const writes = recordWrites(page)
  await open(page, websiteAccount())
  const opener = product(page, 'Signal Archive')
  await expect(opener).toHaveAttribute('aria-haspopup', 'dialog')
  await opener.click()
  const profile = page.getByRole('dialog', { name: 'Signal Archive', exact: true })
  await expect(profile).toBeVisible()
  await expect(profile.locator('.eyebrow')).toHaveText('Competitor profile')
  await expect(profile.getByRole('link', { name: 'signal-archive.example', exact: true })).toHaveAttribute(
    'href',
    'https://signal-archive.example/',
  )
  // The whole reason, never an excerpt, with every citation.
  await expect(profile.getByText(reasons['Signal Archive'], { exact: true })).toBeVisible()
  for (const citation of citations['Signal Archive']) {
    const link = profile.getByRole('link', { name: citation.title, exact: true })
    await expect(link).toHaveAttribute('href', citation.url)
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', /noopener/)
  }
  await expect(
    profile.getByText('Suggested website; no unambiguous company-directory match was found.'),
  ).toBeVisible()
  await expect(
    profile.getByText('AI research suggestion. Check the sources before relying on it.'),
  ).toBeVisible()
  // Each vendor claim keeps its label, observation date and source; the stored prefix is not repeated.
  const claims = profile.getByRole('listitem').filter({ hasText: 'Vendor claim ·' })
  await expect(claims).toHaveCount(3)
  for (const claim of await claims.all()) {
    await expect(claim.locator('time')).toHaveText(/^Dec 1[89], 2026$/)
    await expect(claim.getByRole('link', { name: /^View source: / })).toHaveAttribute(
      'href',
      /^https:\/\/signal-archive\.example\//,
    )
  }
  await expect(
    profile.getByText('The pricing page asks visitors to contact sales.', { exact: true }),
  ).toBeVisible()
  // Older claims that the comparison only counts are listed here in full.
  await expect(claims.filter({ hasText: 'Exports runs as CSV' })).toContainText(
    'The documentation lists CSV export for every run.',
  )
  await expect(profile).not.toContainText('Vendor claim observed')
  const change = profile.getByRole('listitem').filter({ hasText: 'New comparison feature' })
  await expect(change).toContainText('Review one test at a time.')
  await expect(change).toContainText('Compare several test runs.')
  await expect(
    change.getByRole('link', { name: 'View changed page: New comparison feature' }),
  ).toHaveAttribute('href', 'https://signal-archive.example/product')
  await expect(profile.getByText('Failed or partial website reads never count as changes.')).toBeVisible()
  // Customer research is not set up, so there is no evidence shortcut.
  await expect(profile).toContainText('No customer evidence has been added for Signal Archive.')
  await expect(button(profile, 'View customer evidence')).toHaveCount(0)
  await expectFocusTrapped(page, profile)
  await page.keyboard.press('Escape')
  await expect(profile).toHaveCount(0)
  await expect(opener).toBeFocused()

  // Failed reads and directory matches stay explained in the adjacent profile.
  await product(page, 'Bench Ledger').click()
  const bench = page.getByRole('dialog', { name: 'Bench Ledger', exact: true })
  await expect(bench.getByText(reasons['Bench Ledger'], { exact: true })).toBeVisible()
  await expect(bench).toContainText('Website check: The pricing page could not be opened.')
  await expect(bench.getByRole('link', { name: 'Wikidata' })).toHaveAttribute(
    'href',
    'https://www.wikidata.org/wiki/Q4115189',
  )
  await expect(bench).toContainText('This supports the match but does not prove ownership.')
  await button(bench, 'Close dialog').click()
  await expect(product(page, 'Bench Ledger')).toBeFocused()

  // Your own product opens a product profile with its official sources.
  await product(page, 'Xpectra').click()
  const own = page.getByRole('dialog', { name: 'Xpectra', exact: true })
  await expect(own.locator('.eyebrow')).toHaveText('Product profile')
  await expect(own.getByRole('link', { name: 'Xpectra product page' })).toHaveAttribute(
    'href',
    'https://xpectraflow.com/product',
  )
  await page.keyboard.press('Escape')
  expect(writes).toEqual([])
})

test('phones get one card per product with the same facts, and cards open the profile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const writes = recordWrites(page)
  await open(page, websiteAccount())
  await expect(page.getByRole('table', { name: /^Competitor comparison/ })).toBeHidden()
  const card = page.getByRole('listitem').filter({ has: product(page, 'Trace Harbor') })
  await expect(card).toBeVisible()
  await expect(card).toContainText('Direct')
  await expect(card).toContainText('Vendor claims')
  await expect(card).toContainText('Built for hardware validation teams')
  await expect(fact(card, 'Latest change')).toHaveText('No changes')
  await button(page.getByRole('group', { name: 'Show competitors' }), 'Adjacent 1').click()
  await expect(card).toBeHidden()
  await button(page.getByRole('group', { name: 'Show competitors' }), 'All 3').click()
  await product(page, 'Trace Harbor').click()
  const profile = page.getByRole('dialog', { name: 'Trace Harbor', exact: true })
  await expect(profile.getByText(reasons['Trace Harbor'], { exact: true })).toBeVisible()
  await expect(profile).toContainText('No changes since baseline.')
  // A citation without a title still gets a readable link.
  await expect(profile.getByRole('link', { name: 'Source 1', exact: true })).toHaveAttribute(
    'href',
    citations['Trace Harbor'][0].url,
  )
  await page.keyboard.press('Escape')
  await expect(product(page, 'Trace Harbor')).toBeFocused()
  expect(writes).toEqual([])
})

test('with customer research set up, profiles link to evidence and extra watchlist products stay separate', async ({
  page,
}) => {
  const writes = recordWrites(page)
  const state = websiteAccount({ setup: true })
  state.workspace.product.competitors = [
    { name: 'Signal Archive', job: 'Compare two test runs' },
    { name: 'Rig Notes', job: 'Annotate a failed run', url: 'https://rig-notes.example/' },
  ]
  state.workspace.evidence = [record('Signal Archive', 'Comparing runs in Signal Archive takes too long.')]
  await open(page, state)
  const extras = page.getByRole('region', { name: 'Also on your watchlist 1', exact: true })
  await expect(extras).toContainText('Rig Notes')
  await expect(extras).toContainText('Annotate a failed run')
  await expect(extras).not.toContainText('Signal Archive')
  await button(page.getByRole('group', { name: 'Show competitors' }), 'Direct 2').click()
  await expect(extras).toHaveCount(0)
  await button(page.getByRole('group', { name: 'Show competitors' }), 'All 3').click()
  await expect(extras).toBeVisible()
  // Customer research focus and the feedback comparison follow the website research.
  await expect(page.getByRole('region', { name: 'Research focus' })).toContainText(
    'Which test-data problem should we solve next?',
  )
  await expect(page.getByRole('heading', { name: 'Feedback by product' })).toBeVisible()
  await product(page, 'Signal Archive').click()
  const profile = page.getByRole('dialog', { name: 'Signal Archive', exact: true })
  await expect(profile).toContainText('1 customer record about Signal Archive')
  await button(profile, 'View customer evidence').click()
  await expect(profile).toHaveCount(0)
  await expect(page.locator('h1')).toHaveText('Customer evidence')
  await expect(page).toHaveURL(
    new RegExp('#evidence\\?workspace=' + workspaceId + '&product=Signal\\+Archive$'),
  )
  await expect(page.getByLabel('All products')).toHaveValue('Signal Archive')
  await expect(page.locator('.inbox .record')).toHaveCount(1)
  expect(writes).toEqual([])
})

test('empty states explain how competitors arrive and only owners get the research shortcut', async ({
  page,
}) => {
  const writes = recordWrites(page)
  const state = websiteAccount({ discovery: null })
  await open(page, state)
  const empty = page.getByRole('heading', { name: 'No competitors yet', exact: true, level: 2 })
  await expect(empty).toBeVisible()
  await button(page, 'Find competitors from your website').click()
  await expect(page.locator('h1')).toHaveText('Overview')
  await expect(page).toHaveURL(new RegExp('#brief\\?workspace=' + workspaceId + '$'))
  await expect(page.getByLabel('Your website')).toBeVisible()
  for (const role of ['analyst', 'reviewer'] as const) {
    state.user.role = role
    await page.goto('/#watchlist')
    await page.reload()
    await expect(empty).toBeVisible()
    await expect(
      page.getByText('A workspace owner can find competitors from your website on the Overview.'),
    ).toBeVisible()
    await expect(button(page, 'Find competitors from your website')).toHaveCount(0)
  }

  // Research that found nobody says so and points owners back to its settings.
  state.user.role = 'owner'
  state.workspace.discovery = { ...research(), competitors: [], observations: [], changes: [] }
  await page.reload()
  const comparison = page.getByRole('region', { name: 'Comparison', exact: true })
  await expect(comparison.getByRole('heading', { name: 'No competitors found yet' })).toBeVisible()
  await expect(button(page.getByRole('group', { name: 'Show competitors' }), 'All 0')).toBeVisible()
  await button(comparison, 'Manage research').click()
  await expect(page.locator('h1')).toHaveText('Overview')
  expect(writes).toEqual([])
})
