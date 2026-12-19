import { expect, test, type Locator, type Page, type Route } from '@playwright/test'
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

// The value paired with a term in a description list.
const fact = (root: Locator, term: string) =>
  root.locator('dt', { hasText: term }).locator('xpath=following-sibling::dd[1]')
const navItem = (page: Page, label: string) => page.locator('button.nav-item').filter({ hasText: label })

async function open(page: Page, state: Snapshot, post?: (route: Route) => Promise<unknown>) {
  await serve(page, state, post)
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
  // The summary previews the newest claims, competitors before your own product.
  const preview = page.getByRole('region', { name: 'Recent vendor claims' })
  await expectVendorClaims(preview, 2)
  await expect(preview.getByRole('heading')).toHaveText([
    'Recent vendor claims',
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
  const state = websiteAccount()
  const [websites, search] = state.workspace.discovery!.coverage
  websites.detail = '4 of 5 monitored pages read on 2026-12-19.'
  search.detail = 'Live web search last ran 2026-12-12. Daily checks reread the saved websites.'
  await open(page, state)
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
  // Stored ISO days print like every other date.
  await expect(results(page)).toContainText('Live web search last ran Dec 12, 2026.')
  await expect(results(page)).not.toContainText('2026-12-1')
  await button(results(page), 'Manage sources').click()
  await expect(page.locator('h1')).toHaveText('Sources')
  // Sources keeps one line per source; the full note and public searches wait behind Details.
  const monitoring = page.getByRole('region', { name: 'Website monitoring' })
  const card = (label: string) => monitoring.getByRole('listitem').filter({ hasText: label })
  await expect(card('Product websites')).toContainText('4 of 5 pages read')
  await expect(card('Web search')).toContainText(/Last search Dec 12/)
  for (const [label, link] of [
    ['Reddit feedback', 'Search Reddit'],
    ['Meta ads', 'Open Meta Ad Library'],
  ]) {
    await expect(card(label)).toContainText('Not connected')
    await expect(card(label)).toContainText('Nothing collected')
    const details = button(card(label), 'Details for ' + label)
    await expect(details).toHaveAttribute('aria-expanded', 'false')
    await expect(card(label).getByRole('link', { name: link })).toHaveCount(0)
    await details.click()
    await expect(details).toHaveAttribute('aria-expanded', 'true')
    await expect(card(label)).toContainText('1 public search · results are not imported')
    await expect(card(label).getByRole('link', { name: link })).toHaveAttribute('target', '_blank')
  }
  expect(writes).toEqual([])
})

test('when your own website could not be read, the Overview says so and Coverage gives the reason', async ({
  page,
}) => {
  const writes = recordWrites(page)
  const state = websiteAccount()
  const { profile } = state.workspace.discovery!
  profile.checkedAt = checkedAt
  profile.error = 'The home page did not respond on 2026-12-19.'
  await open(page, state)
  const note = page.locator('p').filter({ hasText: 'Your website couldn’t be read in the last check' })
  await expect(note).toBeVisible()
  await button(note, 'View details').click()
  await expect(button(views(page), 'Coverage')).toHaveAttribute('aria-pressed', 'true')
  await expect(results(page)).toContainText('Your website couldn’t be read in the last check')
  await expect(results(page)).toContainText('xpectraflow.com: The home page did not respond on Dec 19, 2026.')
  await expect(results(page)).toContainText(/Checked Dec 19, 2026/)
  expect(writes).toEqual([])
})

test('a next check that is already due reads "Due now" on Overview, Competitors and Sources', async ({
  page,
}) => {
  const writes = recordWrites(page)
  const state = websiteAccount()
  const discovery = state.workspace.discovery!
  discovery.changes = []
  await open(page, state)
  const hero = page.getByText('Next check', { exact: true }).locator('..')
  await expect(hero).toContainText('Dec 20, 2026')
  // Monitoring resumed after its scheduled time: the check is due, not upcoming.
  discovery.nextCheck = '2026-12-19T09:00:00.000Z'
  await page.reload()
  await expect(hero).toHaveText('Next check Due now')
  await expect(page.getByRole('region', { name: 'Latest updates' })).toContainText('Next check · Due now')
  await navItem(page, 'Competitors').click()
  await expect(fact(page.getByRole('region', { name: 'Competitor summary' }), 'Next check')).toHaveText(
    'Due now',
  )
  await navItem(page, 'Sources').click()
  await expect(fact(page.getByRole('region', { name: 'Website monitoring' }), 'Next check')).toHaveText(
    'Due now',
  )
  expect(writes).toEqual([])
})

test('a partial website check warns in an amber toast; a complete check confirms normally', async ({
  page,
}) => {
  const state = websiteAccount()
  const actions: string[] = []
  await open(page, state, async (route) => {
    actions.push(route.request().postDataJSON().action)
    const discovery = state.workspace.discovery!
    if (actions.length === 1) {
      discovery.status = 'partial'
      discovery.error = 'One competitor page could not be read. It is not counted as a change.'
    } else {
      discovery.status = 'ready'
      delete discovery.error
    }
    state.workspace.revision++
    // Like the server: the check's own error is the message when it could not finish.
    const message = discovery.error || 'Website check complete. Changes appear in your competitive landscape.'
    return route.fulfill({ json: { data: state, message } })
  })
  const toast = page.locator('.toast')
  await button(page, 'Check for changes').click()
  await expect(toast).toHaveAttribute('role', 'status')
  await expect(toast).toHaveAttribute('data-tone', 'warning')
  await expect(toast).toContainText('One competitor page could not be read.')
  // Wide screens show the whole warning, so there is nothing to expand.
  await expect(toast).toContainText('It is not counted as a change.')
  await expect(button(toast, 'More')).toBeHidden()
  await expect(page.locator('p').filter({ hasText: 'Some research is unavailable' })).toBeVisible()
  await button(toast, 'Dismiss message').click()
  await expect(toast).toHaveCount(0)
  await button(page, 'Check for changes').click()
  await expect(toast).toContainText('Website check complete.')
  await expect(toast).not.toHaveAttribute('data-tone')
  expect(actions).toEqual(['discoveryRefresh', 'discoveryRefresh'])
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
  // Plain language only: no raw failure codes in the history.
  await expect(runs.nth(0)).toContainText(
    'Unread pages not counted as changes · Reading monitored pages · A page could not be read',
  )
  await expect(runs.nth(0)).not.toContainText('read_failed')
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
