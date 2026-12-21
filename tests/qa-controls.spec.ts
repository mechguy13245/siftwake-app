import { expect, test, type Locator, type Page } from '@playwright/test'
import type { Snapshot } from '../lib/types'

const button = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true })
const modal = (page: Page) => page.getByRole('dialog')
// The value paired with a term in a description list.
const fact = (root: Page | Locator, term: string) =>
  root.locator('dt', { hasText: term }).locator('xpath=following-sibling::dd[1]')
const phone = { width: 320, height: 640 }
const tab = async (page: Page, title: string) => {
  const menu = button(page, 'Open navigation')
  if (await menu.isVisible()) await menu.click()
  await page.locator('button.nav-item:visible').filter({ hasText: title }).click()
  await expect(page.locator('h1')).toHaveText(title)
}
// Owner diagnostics sit in a collapsed "AI evaluations" card in Settings.
const evaluations = async (page: Page) => {
  const panel = page.getByRole('region', { name: 'AI evaluations' })
  await panel.getByText('AI evaluations', { exact: true }).click()
  await expect(panel.locator('details').first()).toHaveAttribute('open', '')
  return panel
}
async function create(page: Page, name: string) {
  await page.goto('/')
  await expect(page.locator('h1')).toHaveText('Overview', { timeout: 25000 })
  await page.locator('.workspace-switch:visible, .mobile-switch:visible').click()
  await button(modal(page), 'New workspace').click()
  await button(modal(page), 'Set up manually').click()
  await modal(page).getByLabel('Product name').fill(name)
  await modal(page).getByLabel('Decision question').fill('Can a user complete a revision?')
  await button(modal(page), 'Create workspace').click()
  await expect(page.getByText('See who’s building in your space')).toBeVisible()
}
async function fits(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  expect(
    await page.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll('dialog[open]')]
        .map((el) => el.scrollWidth - el.clientWidth)
        .filter((n) => n > 1),
    ),
  ).toEqual([])
}
const invalid = async (target: Locator) =>
  expect(await target.evaluate((el) => el.matches(':invalid'))).toBe(true)
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => {
    throw e
  })
})

test('research focus validates product names, markets and URLs, persists edits and discards drafts', async ({
  page,
}) => {
  await page.setViewportSize(phone)
  await create(page, 'Framebox')
  await tab(page, 'Competitors')
  await expect(page.getByText(/Add authorized customer feedback/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'No competitors yet', exact: true })).toBeVisible()
  await button(page, 'Edit research focus').click()
  const dialog = modal(page)
  await expect(dialog).toHaveAccessibleName('Edit research focus')
  await dialog.getByLabel('Market code').fill('5')
  await button(dialog, 'Save research focus').click()
  await invalid(dialog.getByLabel('Market code'))
  await dialog.getByLabel('Market code').fill('ca')
  await dialog.getByLabel('Research question').fill('Do users need an undo button?')
  await dialog.getByLabel('Options to compare').fill('Restore or duplicate')
  await dialog.getByLabel('Decision due').fill('2030-11-23')
  await button(dialog, 'Add competitor').click()
  await button(dialog, 'Add competitor').click()
  await dialog.getByLabel('Competitor 2', { exact: true }).fill('frameBOX')
  await button(dialog, 'Remove competitor 1').click()
  const rival = dialog.getByLabel('Competitor 1', { exact: true })
  await expect(rival).toHaveValue('frameBOX')
  await dialog.getByLabel('Task 1').fill('Restore an edit')
  await dialog.getByLabel('Website 1').fill('http://example.org/')
  await button(dialog, 'Save research focus').click()
  await invalid(dialog.getByLabel('Website 1'))
  await dialog.getByLabel('Website 1').fill('https://example.org/')
  await button(dialog, 'Save research focus').click()
  await expect(dialog.getByRole('alert')).toContainText('Product names must be unique')
  await rival.fill('Framekit')
  await fits(page)
  await button(dialog, 'Save research focus').click()
  await expect(dialog).toHaveCount(0)
  await page.reload()
  const focus = page.getByRole('region', { name: 'Research focus' })
  await expect(fact(focus, 'Market')).toHaveText('Canada · CA')
  await expect(fact(focus, 'Decision due')).toHaveText('Nov 23, 2030')
  await expect(fact(focus, 'Options to compare')).toHaveText('Restore or duplicate')
  // Phones show the watchlist as cards; the table copy stays in the DOM, hidden.
  const framekit = page.locator('tr, li').filter({ hasText: 'Framekit' }).filter({ visible: true })
  await expect(framekit).toHaveCount(1)
  await expect(framekit).toContainText('Restore an edit')
  const link = framekit.getByRole('link', { name: 'example.org', exact: true })
  await expect(link).toHaveAttribute('href', 'https://example.org/')
  await expect(link).toHaveAttribute('target', '_blank')
  await page
    .context()
    .route('https://example.org/**', (route) => route.fulfill({ body: 'Fictional competitor' }))
  const popup = page.waitForEvent('popup')
  await link.click()
  const opened = await popup
  await expect(opened.getByText('Fictional competitor')).toBeVisible()
  await opened.close()
  await button(page, 'Edit research focus').click()
  await button(dialog, 'Remove competitor 1').click()
  await page.keyboard.press('Escape')
  await expect(link).toBeVisible()
  await fits(page)
})

test('all provider choices respect app ownership, enforce consent and recover from missing setup', async ({
  page,
}) => {
  await create(page, 'Studio Lens')
  await tab(page, 'Competitors')
  const d = modal(page)
  await button(page, 'Edit research focus').click()
  await button(d, 'Add competitor').click()
  await d.getByLabel('Competitor 1', { exact: true }).fill('Studio Viewer')
  await button(d, 'Save research focus').click()
  await expect(d).toHaveCount(0)
  await tab(page, 'Sources')
  await expect(page.getByText(/Imports will appear here/)).toBeVisible()
  await page.setViewportSize(phone)
  await button(page, 'Add source').click()
  const provider = d.getByLabel('Provider')
  const product = d.getByRole('combobox', { name: 'Product', exact: true })
  for (const [value, hint] of [
    ['apple', 'APP_ID'],
    ['play', 'PACKAGE'],
    ['reddit', 'Written commercial approval'],
    ['licensed', 'contracted HTTPS feed'],
  ]) {
    await provider.selectOption(value)
    await expect(d).toContainText(hint)
    await expect(product.locator('option')).toHaveCount(['apple', 'play'].includes(value) ? 1 : 2)
    await expect(d.getByLabel(/includes all written reviews/)).toHaveCount(value === 'reddit' ? 0 : 1)
  }
  await product.selectOption('Studio Viewer')
  const prefix = d.getByLabel('Server environment prefix')
  await prefix.fill('9_invalid')
  await d.getByLabel('Source name').fill('Licensed fixture')
  await d.getByLabel('Agreement or permission reference').fill('Synthetic research')
  await d.getByLabel('Retention in days').fill('366')
  await d.getByLabel('Authorized through').fill('2020-01-01')
  const save = button(d, 'Add source')
  await save.click()
  for (const input of [
    prefix,
    d.getByLabel('Retention in days'),
    d.getByLabel('Authorized through'),
    d.getByLabel(/confirm rights/),
  ]) {
    await invalid(input)
  }
  await prefix.fill('qa_unconfigured')
  await expect(prefix).toHaveValue('QA_UNCONFIGURED')
  await expect(d).toContainText('QA_UNCONFIGURED_PROVIDER=licensed')
  await d.getByLabel('Retention in days').fill('15')
  await d.getByLabel('Authorized through').fill('2035-02-02')
  await d.getByLabel(/includes all written reviews/).check()
  await d.getByLabel(/confirm rights/).check()
  await d.getByLabel(/also permits downloading/).check()
  await fits(page)
  await save.click()
  const row = page.locator('.ctrl-row').filter({ hasText: 'Licensed fixture' })
  await expect(row).toContainText('Setup required')
  await expect(row).toContainText('15 days · Export allowed')
  await expect(button(row, 'Sync')).toBeDisabled()
  await button(row, 'Enable').click()
  await expect(page.locator('.controls').getByRole('alert')).toContainText(
    'Credentials or workspace binding missing',
  )
  await button(row, 'Policy').click()
  await d.getByLabel('Retention in days').fill('10')
  await d.getByLabel(/also permits downloading/).uncheck()
  await d.getByLabel(/confirm rights/).check()
  await button(d, 'Save policy').click()
  await expect(row).toContainText('10 days · In-app only')
  await fits(page)
  await button(page, 'Add source').click()
  await prefix.fill('QA_UNCONFIGURED')
  await d.getByLabel('Source name').fill('Duplicated')
  await d.getByLabel('Agreement or permission reference').fill('Synthetic research')
  await d.getByLabel(/confirm rights/).check()
  await save.click()
  await expect(d.getByRole('alert')).toContainText('already in use')
  await button(d, 'Close dialog').click()
  await tab(page, 'Competitors')
  await button(page, 'Edit research focus').click()
  await button(d, 'Remove competitor 1').click()
  await button(d, 'Save research focus').click()
  await expect(d.getByRole('alert')).toContainText('Remove the associated feed')
  await page.keyboard.press('Escape')
  await tab(page, 'Sources')
  await button(row, 'Remove Licensed fixture').click()
  await expect(d).toContainText('cannot be undone')
  await page.keyboard.press('Escape')
  await expect(row).toBeVisible()
  await button(row, 'Remove Licensed fixture').click()
  await button(d, 'Remove source data').click()
  await expect(row).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Customer feedback feeds', exact: true })).toBeVisible()
  await expect(row).toHaveCount(0)
})

// Rehearsals are only available for named projects. Leave the seeded
// workspaces unambiguous for other workflows that use the same database.
async function retireStudy(page: Page, name: string) {
  await tab(page, 'Competitors')
  await button(page, 'Edit research focus').click()
  await modal(page).getByLabel('Product name').fill(name)
  await button(modal(page), 'Save research focus').click()
  await expect(modal(page)).toHaveCount(0)
  await tab(page, 'Settings')
  await expect(button(page, 'Open task')).toHaveCount(0)
}

test('video practice and consent gates, failed observation retry, pausing and deleting manual research', async ({
  page,
}) => {
  await create(page, 'VIDLASH')
  await tab(page, 'Settings')
  await expect(page.getByText(/Single-user mode/)).toBeVisible()
  await expect(button(page, 'Issue key')).toHaveCount(0)
  const diagnostics = await evaluations(page)
  await expect(diagnostics.getByText(/Run an analysis from the decision brief/)).toBeVisible()
  await expect(button(page, 'Trace history')).toHaveCount(0)
  await page.setViewportSize(phone)
  await button(page, 'Open task').click()
  const d = modal(page)
  await expect(d.getByLabel('Session')).toBeFocused()
  await button(d, 'Start practice').click()
  const cost = d.getByLabel(/What will this correction cost/)
  await button(d, 'Simulate correction').click()
  await invalid(cost)
  await cost.selectOption('?')
  await button(d, 'Simulate correction').click()
  await expect(d).toContainText('Answer differed · A')
  await expect(d).toContainText('Response — Unsure')
  await expect(button(d, 'Save observed result')).toHaveCount(0)
  await button(d, 'Start over').click()
  await d.getByLabel('Session').selectOption('observe')
  await d.getByLabel('Variant').selectOption('B')
  await button(d, 'Start observation').click()
  await invalid(d.getByRole('checkbox'))
  await d.getByRole('checkbox').check()
  await button(d, 'Start observation').click()
  await expect(d).toContainText('10 credits will remain')
  await cost.selectOption('2')
  await button(d, 'Simulate correction').click()
  await expect(d).toContainText('Correct response · B')
  const help = d.getByLabel('Facilitator assistance')
  await help.selectOption('assisted')
  await expect(d).toContainText('0 of 1')
  await d.getByRole('checkbox').check()
  await help.selectOption('unaided')
  await expect(d).toContainText('1 of 1')
  await expect(d.getByRole('checkbox')).not.toBeChecked()
  await button(d, 'Save observed result').click()
  await invalid(d.getByRole('checkbox'))
  await d.getByRole('checkbox').check()
  await page.route(
    '**/api/studio',
    (route) => route.fulfill({ status: 503, json: { error: 'Temporary study outage' } }),
    { times: 1 },
  )
  await button(d, 'Save observed result').click()
  await expect(d.getByRole('alert')).toContainText('Temporary study outage')
  await fits(page)
  await button(d, 'Save observed result').click()
  await expect(d.getByRole('status')).toContainText('One anonymous simulation outcome')
  await button(d, 'Close').click()
  await tab(page, 'Customer evidence')
  await expect(page.locator('.record')).toHaveCount(1)
  await expect(page.locator('.record')).toContainText('Observed usability simulation B')
  await tab(page, 'Sources')
  const manual = page.locator('.ctrl-row').filter({ has: button(page, 'Policy') })
  await expect(manual).toContainText('1 record')
  await manual.getByText('Permissions and connection details', { exact: true }).click()
  await expect(manual).toContainText('90 days')
  await button(manual, 'Pause').click()
  await expect(manual).toContainText('Paused')
  await tab(page, 'Settings')
  await button(page, 'Open task').click()
  await expect(d.getByLabel('Session').locator('option')).toHaveCount(1)
  await button(d, 'Close').click()
  await tab(page, 'Sources')
  await button(manual, 'Enable').click()
  await expect(manual).toContainText('Available')
  await button(manual, 'Remove Studio research').click()
  await button(d, 'Remove source data').click()
  await expect(manual).toContainText('Paused')
  await expect(manual).toContainText('0 records')
  await expect(page.getByText(/Imports will appear here/)).toBeVisible()
  await tab(page, 'Customer evidence')
  await expect(page.locator('.record')).toHaveCount(0)
  await retireStudy(page, 'Finished video study')
})

test('travel rehearsal separates practice, uncertainty, assisted completion and discarded observations', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await create(page, 'GATELEAF')
  await tab(page, 'Settings')
  await button(page, 'Open task').click()
  const d = modal(page)
  await button(d, 'Start practice').click()
  const submit = button(d, 'Check selection')
  await expect(submit).toBeDisabled()
  const flight = d.getByLabel(/Return flight/)
  await flight.check()
  await d.getByLabel('Unsure').check()
  await expect(flight).not.toBeChecked()
  await submit.click()
  await expect(d).toContainText('Answer differed · A')
  await expect(d).toContainText('Response — Unsure')
  await button(d, 'Start over').click()
  const observe = async () => {
    await d.getByLabel('Session').selectOption('observe')
    await d.getByLabel('Variant').selectOption('B')
    await d.getByRole('checkbox').check()
    await button(d, 'Start observation').click()
    await expect(d.getByText('Review after date change')).toHaveCount(3)
  }
  await observe()
  await button(d, 'Discard').click()
  await button(page, 'Open task').click()
  await observe()
  await d.getByLabel('Unsure').check()
  for (const name of ['Hotel booking', 'Travel insurance', 'Visa application draft']) {
    await d.getByLabel(new RegExp(name)).check()
  }
  await expect(d.getByLabel('Unsure')).not.toBeChecked()
  await fits(page)
  await submit.click()
  await expect(d).toContainText('Correct response · B')
  await d.getByLabel('Facilitator assistance').selectOption('assisted')
  await expect(d).toContainText('0 of 1')
  await d.getByRole('checkbox').check()
  await button(d, 'Save observed result').click()
  await expect(d.getByRole('status')).toContainText('One anonymous simulation outcome')
  await button(d, 'Start over').click()
  await expect(d.getByLabel('Session')).toHaveValue('practice')
  await expect(d.getByLabel('Variant')).toHaveValue('A')
  await button(d, 'Close').click()
  await tab(page, 'Customer evidence')
  await page.reload()
  await expect(page.locator('.record')).toHaveCount(1)
  await expect(page.locator('.record')).toContainText('Facilitator provided help')
  await tab(page, 'Sources')
  await button(page, 'Remove Studio research').click()
  await button(d, 'Remove source data').click()
  await expect(d).toHaveCount(0)
  await retireStudy(page, 'Finished travel study')
})

// The local fixture starts as owner without a sign-in screen. Expose the hosted
// owner controls only in this page. Issuing, using and revoking the disposable
// keys still go through the real local server and separate browser sessions.
test.describe('workspace membership', () => {
  const owner = async (page: Page) => {
    await page.route('**/api/studio*', async (route) => {
      const response = await route.fetch()
      const json = await response.json()
      const data = json.data ?? json
      if (data.user?.role === 'owner') data.user.local = false
      await route.fulfill({ response, json })
    })
    await create(page, 'Member fixture')
    await tab(page, 'Settings')
  }
  const issue = async (page: Page, role: 'reviewer' | 'analyst') => {
    await button(page, 'Issue key').click()
    const d = modal(page)
    await expect(d.locator('code')).toHaveCount(0)
    await button(d, 'Create 30-day key').click()
    await invalid(d.getByLabel('Name'))
    await d.getByLabel('Name').fill('Test ' + role)
    await d.getByLabel('Role').selectOption(role)
    await button(d, 'Create 30-day key').click()
    await expect(d.getByText(/shown once/)).toBeVisible()
    return d.locator('code').innerText()
  }
  const revoke = async (page: Page, role: string) => {
    const row = page.locator('.ctrl-row').filter({ hasText: 'Test ' + role })
    await expect(row).toContainText(role + ' · Expires')
    await button(row, 'Revoke').click()
    await page.keyboard.press('Escape')
    await expect(row).toBeVisible()
    await button(row, 'Revoke').click()
    await button(modal(page), 'Revoke access').click()
    await expect(row).toHaveCount(0)
  }
  test('issued access is scoped by workspace and role, and revocation expires open sessions', async ({
    page,
    browser,
  }) => {
    // Avoid updating the host clipboard with ephemeral test credentials.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } })
    })
    await owner(page)
    await page.setViewportSize(phone)
    for (const role of ['reviewer', 'analyst'] as const) {
      const key = await issue(page, role)
      await button(page, 'Copy key').click()
      await expect(button(page, 'Copied')).toBeVisible()
      await fits(page)
      await button(page, 'Close dialog').click()
      const member = await browser.newPage()
      try {
        await member.goto('/')
        await button(member, 'Sign out').click()
        await button(modal(member), 'Sign out').click()
        const signIn = async () => {
          await member.getByLabel('Access key').fill(key)
          await button(member, 'Sign in').click()
        }
        await signIn()
        await expect(member.locator('h1')).toHaveText('Overview')
        await expect(button(member, 'Studio portfolio')).toHaveCount(0)
        await member.locator('.workspace-switch:visible').click()
        await expect(modal(member).locator('.switch-row')).toHaveCount(1)
        await expect(modal(member)).toContainText('Member fixture')
        await expect(button(modal(member), 'New workspace')).toHaveCount(0)
        await member.keyboard.press('Escape')
        await tab(member, 'Competitors')
        const edit = button(member, 'Edit research focus')
        if (role === 'analyst') {
          await edit.click()
          await modal(member).getByLabel('Options to compare').fill('Team revision')
          await button(modal(member), 'Save research focus').click()
          await expect(member.getByText('Team revision')).toBeVisible()
        } else await expect(edit).toHaveCount(0)
        await tab(member, 'Sources')
        for (const name of ['Add source', 'Policy', 'Pause', 'Remove Studio research'])
          await expect(button(member, name)).toHaveCount(0)
        await member.getByText('Permissions and connection details', { exact: true }).click()
        // Members see the redacted agreement, never the owner's policy text.
        await expect(fact(member, 'Agreement')).toHaveText('Approved')
        await expect(fact(member, 'Authorized through')).toBeVisible()
        await tab(member, 'Settings')
        await expect(member.getByText('Test ' + role + ' · ' + role)).toBeVisible()
        await expect(button(member, 'Issue key')).toHaveCount(0)
        await expect(member.getByText('AI evaluations')).toHaveCount(0)
        await page.reload()
        await revoke(page, role)
        await member.reload()
        await expect(member.locator('h1')).toHaveText('Studio sign in')
        await signIn()
        await expect(member.locator('form').getByRole('alert')).toBeVisible()
      } finally {
        await member.close()
      }
    }
  })
  test('copying a one-time key offers manual recovery when clipboard APIs are unavailable', async ({
    page,
  }) => {
    await owner(page)
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    })
    await issue(page, 'reviewer')
    await button(page, 'Copy key').click()
    await expect(modal(page).getByRole('alert')).toContainText('Select and copy')
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } })
    })
    await button(page, 'Copy key').click()
    await expect(button(page, 'Copied')).toBeVisible()
    await expect(modal(page).getByRole('alert')).toHaveCount(0)
    await button(page, 'Close dialog').click()
    await revoke(page, 'reviewer')
  })
})

test('every sample comparison count opens the matching records and respects the friction filter', async ({
  page,
}) => {
  await page.goto('/#watchlist')
  await expect(page.locator('h1')).toHaveText('Competitors', { timeout: 25000 })
  await button(page, 'Edit research focus').click()
  await expect(modal(page).getByLabel('Product name')).toHaveAttribute('readonly')
  await button(modal(page), 'Remove competitor 1').click()
  await button(modal(page), 'Save research focus').click()
  await expect(modal(page).getByRole('alert')).toContainText('Remove retained evidence')
  await page.keyboard.press('Escape')
  // The page also lists the watchlist as a table; the counts live in the feedback comparison.
  const table = page.locator('.comparison').getByRole('table')
  const d = modal(page)
  for (const mode of ['All mentions', 'Friction only']) {
    if (mode === 'Friction only') await page.setViewportSize(phone)
    await button(page, mode).click()
    await expect(button(page, mode)).toHaveAttribute('aria-pressed', 'true')
    const cells = table.getByRole('button')
    await expect(cells.first()).toBeVisible()
    for (const cell of await cells.all()) {
      const count = Number(await cell.innerText())
      await cell.click({ timeout: 4000 })
      await expect(d).toContainText(count + ' record')
      if (count > 10) await button(d, 'Show more records').click()
      await expect(d.locator('blockquote')).toHaveCount(count)
      if (mode === 'Friction only') await expect(d.getByText(/^(Positive|Neutral)$/)).toHaveCount(0)
      const full = d.locator('summary').first()
      if (await full.isVisible()) {
        await full.click()
        await expect(d.locator('details[open] p').first()).toBeVisible()
        await full.click()
      }
      await fits(page)
      await page.keyboard.press('Escape')
      await expect(d).toHaveCount(0)
    }
    await fits(page)
  }
  await button(page, 'All mentions').click()
  await tab(page, 'Sources')
  await expect(page.getByText(/This example uses fictional records/)).toBeVisible()
  await expect(button(page, 'Add source')).toHaveCount(0)
  await tab(page, 'Settings')
  await expect(button(page, 'Open task')).toHaveCount(0)
  await button(await evaluations(page), 'Trace history').click()
  await expect(d).toContainText('Stage timing')
  await fits(page)
  await button(d, 'Close dialog').click()
})

test('market filtering, additional records, release history and partial import diagnostics', async ({
  page,
}) => {
  await create(page, 'Flux Feed')
  await tab(page, 'Customer evidence')
  const d = modal(page)
  await button(page, 'Add evidence').first().click()
  await d.getByText('Import CSV', { exact: true }).first().click()
  const date = new Date(Date.now() - 86400000).toISOString().slice(0, 10)
  const rows = [
    'text,product,kind,date,country,language,externalId,url',
    ...Array.from(
      { length: 13 },
      (_, i) =>
        'My video export failed on attempt ' +
        (i + 1) +
        '. I had to retry the download from scratch.,Flux Feed,review,' +
        date +
        ',US,en,review-' +
        i +
        ',https://example.org/review/' +
        i,
    ),
    ...Array.from(
      { length: 4 },
      (_, i) =>
        'Export tool changed revision ' +
        (i + 1) +
        ',Flux Feed,release,' +
        date +
        ',US,en,release-' +
        i +
        ',https://example.org/release/' +
        i,
    ),
    'Canada only release,Flux Feed,release,' + date + ',CA,en,release-ca,',
    'Unspecified market release,Flux Feed,release,' + date + ',,en,release-xx,',
    'Product not listed,Missing product,review,' + date + ',CA,en,missing,',
  ]
  await d.locator('textarea').fill(rows.join('\n'))
  await d.getByRole('checkbox').check()
  await d.locator('button[type=submit]').click()
  await expect(d).toContainText('19 accepted')
  await button(d, 'Done').click()
  await tab(page, 'Sources')
  const summary = page.getByText('View issues (1)', { exact: true })
  await summary.click()
  await expect(page.locator('details[open]')).toContainText(
    'Row 21 needs your product or a competitor in your research focus.',
  )
  await summary.click()
  await expect(page.locator('details[open]')).toHaveCount(0)
  await page.setViewportSize({ width: 375, height: 750 })
  await tab(page, 'Competitors')
  const comparison = page.locator('.comparison')
  const cells = comparison.getByRole('table').getByRole('button')
  await cells.filter({ hasText: '13' }).first().click({ timeout: 5000 })
  await expect(d.locator('article')).toHaveCount(10)
  await button(d, 'Show more records').click()
  await expect(d.locator('article')).toHaveCount(13)
  await expect(button(d, 'Show more records')).toHaveCount(0)
  await expect(d.getByRole('link', { name: 'Open source' }).first()).toHaveAttribute(
    'href',
    /^https:\/\/example.org\/review\//,
  )
  await button(d, 'Close dialog').click()
  await expect(page.locator('.compare-event')).toHaveCount(3)
  await button(page, 'All 4 changes').click()
  await expect(page.locator('.compare-event')).toHaveCount(4)
  await page.locator('.compare-event').last().click()
  await expect(d).toContainText('Before')
  await expect(d).toContainText('After')
  await fits(page)
  await page.keyboard.press('Escape')
  await button(page, 'Show fewer changes').click()
  await expect(page.locator('.compare-event')).toHaveCount(3)
  const market = page.getByLabel('Comparison market')
  for (const [code, release] of [
    ['CA', 'Canada only release'],
    ['Unknown', 'Unspecified market release'],
  ]) {
    await market.selectOption(code)
    await expect(page.locator('.compare-event')).toHaveCount(1)
    await expect(page.locator('.compare-event')).toContainText(release)
    await expect(comparison.getByRole('table')).toHaveCount(0)
    await expect(page.getByText(/Add authorized customer feedback/)).toBeVisible()
    await fits(page)
  }
  await market.selectOption('US')
  await expect(comparison.getByRole('table')).toBeVisible()
})

test('simulated authorized sync reports a provider outage and recovers on retry', async ({ page }) => {
  await create(page, 'Offline service')
  await tab(page, 'Sources')
  let snapshot: Snapshot
  let requests = 0
  await page.route('**/api/studio*', async (route) => {
    if (route.request().method() === 'GET') {
      const response = await route.fetch()
      snapshot = await response.json()
      const ws = snapshot.workspace
      ws.sources.push({
        ...ws.sources[0],
        id: 'mock',
        product: ws.product.name,
        provider: 'apple',
        name: 'Simulated publisher',
        configKey: 'MOCK_APPLE',
      })
      ws.configStatus.mock = true
      return route.fulfill({ response, json: snapshot })
    }
    const action = route.request().postDataJSON()
    expect(action).toMatchObject({ action: 'sync', id: 'mock' })
    requests++
    const source = snapshot.workspace.sources[1]
    if (requests === 1) {
      source.lastError = 'Simulated provider outage'
    } else {
      delete source.lastError
      source.lastSuccess = new Date().toISOString()
    }
    return route.fulfill({ json: { data: snapshot } })
  })
  await page.reload()
  const row = page.locator('.ctrl-row').filter({ hasText: 'Simulated publisher' })
  await expect(row).toContainText('Awaiting sync')
  await button(row, 'Sync').click()
  await expect(row).toContainText('Check feed')
  await expect(row.getByRole('alert')).toContainText('Simulated provider outage')
  await button(row, 'Sync').click()
  await expect(row).toContainText('Current')
  await expect(row.getByRole('alert')).toHaveCount(0)
  await expect(row).toContainText('Last import')
  expect(requests).toBe(2)
})

test('mobile diagnostic failures distinguish unavailable history, failed exports and failed analysis', async ({
  page,
}) => {
  await page.setViewportSize(phone)
  let unavailable = true
  await page.route('**/api/studio*', async (route) => {
    const response = await route.fetch()
    const json: Snapshot = await response.json()
    const diagnostics = json.diagnostics!
    if (unavailable) {
      diagnostics.history = 'unavailable'
      diagnostics.runs = []
    } else {
      diagnostics.runs = [{ ...diagnostics.runs[0], status: 'error', validation: 0, exportState: 'failed' }]
    }
    await route.fulfill({ response, json })
  })
  await page.goto('/#settings')
  await expect(page.locator('h1')).toHaveText('Settings', { timeout: 25000 })
  const panel = await evaluations(page)
  await expect(panel.getByText('Trace history is unavailable', { exact: false })).toBeVisible()
  await expect(button(panel, 'Trace history')).toHaveCount(0)
  unavailable = false
  await page.reload()
  await evaluations(page)
  await expect(panel).toContainText('Analysis failed')
  await expect(panel).toContainText('Mastra export failed')
  await button(panel, 'Trace history').click()
  await expect(modal(page)).toContainText('No verified brief was saved')
  await expect(modal(page)).toContainText('Mastra export failed')
  await fits(page)
  await page.keyboard.press('Escape')
  await expect(modal(page)).toHaveCount(0)
})
