import { test, expect, type Locator, type Page } from '@playwright/test'

const button = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog').last()
const phone = { width: 320, height: 568 }

async function navigate(page: Page, title: string) {
  const menu = button(page, 'Open navigation')
  if (await menu.isVisible()) await menu.click()
  await page.locator('button.nav-item:visible').filter({ hasText: title }).click()
  await expect(page.locator('h1')).toHaveText(title)
}

async function checkWidth(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  for (const surface of await page.locator('html, dialog[open]').all()) {
    expect(await surface.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  }
}

async function openRecord(page: Page) {
  const record = dialog(page).locator('.record').first()
  const quote = await record.locator('.record-text').textContent()
  await record.press('Enter')
  const detail = page.getByRole('dialog', { name: 'Evidence detail' })
  await expect(detail.locator('blockquote')).toHaveText(quote!)
  await checkWidth(page)
  await page.keyboard.press('Escape')
  await expect(detail).toHaveCount(0)
  await expect(record).toBeFocused()
}

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => {
    throw e
  })
  await page.goto('/#report')
  await expect(button(page, 'Review finding')).toBeVisible({ timeout: 25000 })
})

test('chart periods, sentiment filters, keyboard drill-down and nested record return', async ({ page }) => {
  const chart = page.getByRole('region', { name: 'Evidence volume over time' })
  const period = chart.getByLabel('Chart period')
  const legend = chart.getByRole('button', { name: /Filter chart by/ })
  const readout = chart.locator('[aria-live]')
  for (const days of [28, 90, 14]) {
    if (days === 14) await page.setViewportSize(phone)
    await period.selectOption(String(days))
    await expect(chart.locator('.period')).toHaveCount(days === 90 ? 15 : 14)
    const totals = (await legend.locator('b').allTextContents()).map(Number)
    expect(totals.length).toBeGreaterThan(1)
    const total = totals.reduce((a, b) => a + b)
    await expect(readout).toContainText(total + ' records')
    for (const [index, count] of totals.entries()) {
      const filter = legend.nth(index)
      await filter.click()
      await expect(filter).toHaveAttribute('aria-pressed', 'true')
      await expect(readout).toContainText(count + ' record')
      await expect(chart.locator('.period:enabled')).not.toHaveCount(0)
      await filter.click()
      await expect(filter).toHaveAttribute('aria-pressed', 'false')
    }
    const bar = chart.locator('.period:enabled').last()
    await bar.focus()
    const [label, counts] = (await bar.getAttribute('aria-label'))!.split(' · ')
    const expectedRows = counts.split(', ').reduce((sum, item) => sum + parseInt(item), 0)
    await expect(readout).toContainText(label)
    await bar.press('Space')
    await expect(dialog(page)).toHaveAccessibleName(label)
    await expect(dialog(page).locator('.record')).toHaveCount(expectedRows)
    await openRecord(page)
    await page.keyboard.press('Escape')
    await expect(bar).toBeFocused()
    await checkWidth(page)
  }
})

test('method, ranked sort order, supporting evidence, counterpoints and trend tabs', async ({ page }) => {
  for (const name of ['How findings are ranked', 'Review method']) {
    await button(page, name).click()
    await expect(dialog(page)).toHaveAccessibleName('How to read this brief')
    await button(dialog(page), 'Close dialog').click()
  }
  await expect(page.locator('.lead-insight .basis')).toContainText(
    'US · 7 reports of friction · 2 positive · 2 neutral',
  )
  await expect(page.locator('.lead-actions')).toContainText('13 of 37 records match')
  const quote = page.locator('.counter-quote')
  await quote.click()
  await expect(quote).toContainText((await dialog(page).locator('blockquote').textContent())!)
  await page.keyboard.press('Escape')
  const sort = page.getByLabel('Sort findings')
  const rows = page.locator('.f-line')
  const original = await rows.locator('.f-topic b').allTextContents()
  expect(original.length).toBeGreaterThan(1)
  await sort.selectOption('evidence')
  const counts = (await rows.locator('.f-evidence').allTextContents()).map((t) => parseInt(t))
  expect(counts).toEqual([...counts].sort((a, b) => b - a))
  await sort.selectOption('confidence')
  const confidence = (await rows.locator('.certainty').allTextContents()).map((t) =>
    ['high', 'medium', 'low'].indexOf(t.trim()),
  )
  expect(confidence).toEqual([...confidence].sort((a, b) => a - b))
  await sort.selectOption('priority')
  await expect(rows.locator('.f-topic b')).toHaveText(original)
  await page.setViewportSize(phone)
  for (const row of await rows.all()) {
    const title = await row.locator('small').textContent()
    await row.click()
    const modal = dialog(page)
    await expect(modal).toHaveAccessibleName(title!)
    for (const tab of [/^Positive experiences \(/, /^Evidence \(/]) {
      const switcher = modal.getByRole('button', { name: tab })
      await switcher.click()
      await expect(switcher).toHaveAttribute('aria-pressed', 'true')
      const n = Number((await switcher.textContent())!.match(/\d+/)![0])
      await expect(modal.locator('.record')).toHaveCount(n)
      if (n) await openRecord(page)
      else await expect(modal).toContainText(/No (positive experiences|supporting records) found/)
    }
    await button(modal, 'Trends').click()
    await expect(modal).toContainText('14-day windows')
    await checkWidth(page)
    await page.keyboard.press('Escape')
  }
})

test('every product coverage card filters evidence to that product, competitors shortcut works', async ({
  page,
}) => {
  const cards = page.locator('.coverage-grid button')
  const products = await cards.locator('b').allTextContents()
  expect(products.length).toBeGreaterThan(1)
  for (const [i, product] of products.entries()) {
    const count = parseInt((await cards.nth(i).locator('small').textContent())!)
    await cards.nth(i).click()
    await expect(page.getByLabel('All products')).toHaveValue(product)
    await expect(page.locator('.record-header b')).toHaveText(Array(count).fill(product))
    await navigate(page, 'Decision brief')
  }
  await button(page.locator('.coverage'), 'Competitors').click()
  await expect(page.locator('h1')).toHaveText('Competitors')
})

async function logDecision(page: Page, choice: string) {
  await button(page, 'Review finding').click()
  await button(page, 'Log decision').click()
  const modal = dialog(page)
  const option = modal.getByRole('combobox')
  await expect(option).toBeFocused()
  await option.selectOption(choice)
  const paused = ['hold', 'dismiss'].includes(choice)
  await expect(modal.getByLabel('Owner')).toHaveCount(paused ? 0 : 1)
  if (paused) {
    await button(modal, 'Save decision').click()
    await expect(modal.getByLabel('Reason')).toBeFocused()
  } else {
    await modal.getByLabel('Owner').fill('QA ' + choice)
    if (choice === 'test') await modal.getByLabel('Baseline').fill('Three successful edits')
    else {
      await expect(modal.getByLabel('Success metric')).toHaveCount(0)
      await expect(modal.getByLabel('Hypothesis')).toHaveCount(0)
      await modal
        .getByLabel(choice === 'watch' ? 'What to monitor' : 'Who to interview')
        .fill(choice === 'watch' ? 'Count failed revisions each Friday.' : 'People who stopped editing.')
    }
  }
  await modal.locator('[name=notes]').fill('Sample decision ' + choice)
  await checkWidth(page)
  await button(modal, 'Save decision').click()
  await expect(page.locator('h1')).toHaveText('Decisions')
  await expect(page.getByRole('main')).toBeFocused()
  const status = page.getByLabel('Decision status')
  const label = choice === 'hold' ? 'On hold' : choice === 'dismiss' ? 'Dismissed' : 'Planned'
  await status.selectOption({ label })
  const row = page.locator('.decision-row').first()
  await expect(row).toContainText(choice.charAt(0).toUpperCase() + choice.slice(1) + ' ·')
  await expect(row.locator('.chip')).toHaveText(label)
  await row.focus()
  await expect(row).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(modal.locator('.eyebrow')).toContainText(label)
  await expect(modal).toContainText('Sample decision ' + choice)
  await expect(button(modal, 'Mark as shipped')).toHaveCount(choice === 'test' ? 1 : 0)
  await expect(button(modal, 'Record check-in')).toHaveCount(paused || choice === 'test' ? 0 : 1)
  await checkWidth(page)
}

for (const choice of ['test', 'interview', 'watch', 'hold', 'dismiss']) {
  test('save, inspect and filter the ' + choice + ' decision', async ({ page }) => {
    if (choice !== 'test') await page.setViewportSize(phone)
    await logDecision(page, choice)
    await dialog(page).locator('summary').press('Enter')
    await openRecord(page)
    await page.keyboard.press('Escape')
    const status = page.getByLabel('Decision status')
    if (choice === 'hold' || choice === 'dismiss') {
      await status.selectOption({ label: choice === 'hold' ? 'Dismissed' : 'On hold' })
      const action = choice === 'hold' ? 'Hold ·' : 'Dismiss ·'
      await expect(page.locator('.decision-main').filter({ hasText: action })).toHaveCount(0)
    }
    await status.selectOption('all')
    await navigate(page, 'Decision brief')
    await expect(page.locator('.f-line').first()).toContainText('Logged')
  })
}

test('cancel and resubmit shipment, validate outcomes, and retain repeated reviews on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await logDecision(page, 'test')
  const modal = dialog(page)
  const status = page.getByLabel('Decision status')
  await button(modal, 'Mark as shipped').press('Enter')
  await button(modal, 'Cancel').click()
  await button(modal, 'Mark as shipped').press('Enter')
  await checkWidth(page)
  await button(modal, 'Confirm shipment').click()
  await expect(modal.locator('.checkpoints > div')).toHaveText([/Day 7 .*Scheduled/, /Day 30 .*Scheduled/])
  await page.keyboard.press('Escape')
  await status.selectOption('shipped')
  await page.locator('.decision-row').first().click()
  await button(modal, 'Record outcome').click()
  await button(modal, 'Cancel').click()
  await button(modal, 'Record outcome').press('Enter')
  await expect(modal).toContainText('Early outcomes stay in the log')
  const result = modal.locator('[name=result]')
  const next = modal.getByLabel('Next step')
  const numerator = modal.getByLabel('Result count')
  const denominator = modal.getByLabel('Eligible total')
  const save = button(modal, 'Save outcome')
  await save.click()
  await expect(result).toBeFocused()
  await result.fill('No successful exports in this cohort.')
  await save.click()
  await expect(next).toBeFocused()
  await next.fill('Repeat with new users')
  for (const [a, b] of [
    ['5', ''],
    ['', '4'],
    ['5', '4'],
  ]) {
    await numerator.fill(a)
    await denominator.fill(b)
    await save.click()
    await expect(modal.getByRole('alert')).toContainText('Provide both counts')
  }
  for (const [a, b] of [
    ['-1', '4'],
    ['1.5', '4'],
    ['0', '0'],
  ]) {
    await numerator.fill(a)
    await denominator.fill(b)
    await save.click()
    await expect(modal.locator('input:invalid')).toHaveCount(1)
  }
  await numerator.fill('0')
  await denominator.fill('4')
  await checkWidth(page)
  await save.click()
  await expect(modal).toContainText('0 of 4 · 0.0%')
  await button(modal, 'Record outcome').click()
  await result.fill('New cohort still recruiting')
  await next.fill('Check in a week')
  await save.click()
  await expect(modal).toContainText('New cohort still recruiting')
  await expect(modal.locator('.eyebrow')).toContainText('Outcome recorded')
  await expect(modal.locator('.checkpoints > div')).toHaveText([/Day 7 .*Scheduled/, /Day 30 .*Scheduled/])
  await expect(modal.locator('.decision-context b').filter({ hasText: 'Early outcome' })).toHaveCount(2)
  await page.reload()
  await status.selectOption({ label: 'Outcome recorded' })
  const row = page.locator('.decision-row').first()
  await expect(row).toContainText('Day 7 scheduled')
  await row.click()
  await expect(modal).toContainText('0 of 4 · 0.0%')
  await expect(modal).toContainText('Check in a week')
  await expect(modal.locator('.decision-context')).toHaveCount(2)
  await page.keyboard.press('Escape')
  await page.clock.setFixedTime(new Date(Date.now() + 31 * 86_400_000))
  await status.selectOption('all')
  await expect(row).toContainText('Day 7 missed · Day 30 due')
  await row.click()
  await expect(modal.locator('.checkpoints > div')).toHaveText([/Day 7 .*Missed/, /Day 30 .*Due/])
  await checkWidth(page)
})

test('cancel approval, approve, cancel replacement, rerun and revoke export', async ({ page }) => {
  const approve = button(page, 'Approve brief')
  const exported = button(page, 'Export brief')
  const run = button(page.locator('.toolbar'), 'Run analysis')
  const modal = dialog(page)
  if (await exported.isVisible()) {
    await run.click()
    await button(modal, 'Run analysis').click()
  }
  await approve.click()
  await button(modal, 'Cancel').click()
  await expect(exported).toHaveCount(0)
  await approve.click()
  await button(modal, 'Confirm approval').click()
  await expect(exported).toBeEnabled()
  await page.reload()
  await expect(page.locator('.approved')).toContainText('Approved by')
  await run.click()
  await button(modal, 'Cancel').click()
  await expect(exported).toBeEnabled()
  await run.click()
  await button(modal, 'Run analysis').click()
  await expect(approve).toBeEnabled()
  await expect(exported).toHaveCount(0)
  await expect(page.locator('.heading')).toContainText('Draft')
})

test('spaces alone cannot justify dismissing a finding', async ({ page }) => {
  await button(page, 'Review finding').click()
  await button(page, 'Log decision').click()
  const modal = dialog(page)
  await modal.getByRole('combobox').selectOption('dismiss')
  await modal.getByLabel('Reason').fill('   ')
  await button(modal, 'Save decision').click()
  await expect(modal.getByRole('alert')).toContainText('reason')
  await button(modal, 'Cancel').click()
  await expect(button(modal, 'Log decision')).toBeVisible()
})

test('editing a cited record invalidates a logged decision and approval in its own workspace', async ({
  page,
}) => {
  const modal = dialog(page)
  await page.locator('.workspace-switch').click()
  await button(modal, 'New workspace').click()
  await button(modal, 'Set up manually').click()
  await modal.getByLabel('Product name').fill('Decision QA')
  await modal.getByLabel('Decision question').fill('Can new users export a clip?')
  await button(modal, 'Create workspace').click()
  await expect(page.getByText('See who’s building in your space')).toBeVisible()
  await navigate(page, 'Decisions')
  await button(page, 'Open brief').click()
  await button(page, 'Add evidence').click()
  await modal
    .locator('[name=text]')
    .fill('My export failed twice. I waited five minutes before starting over.')
  await modal.getByRole('checkbox').check()
  await button(modal, 'Save evidence').click()
  await logDecision(page, 'hold')
  await page.keyboard.press('Escape')
  await navigate(page, 'Decision brief')
  await button(page, 'Approve brief').click()
  await button(modal, 'Confirm approval').click()
  await expect(button(page, 'Export brief')).toBeDisabled()
  await button(page, 'Review finding').click()
  await modal.locator('.record').first().click()
  await button(modal, 'Edit').click()
  await modal.locator('[name=text]').fill('My export failed three times. I could not download the clip.')
  await modal.getByRole('checkbox').check()
  await button(modal, 'Save changes').click()
  await expect(modal).toHaveCount(0)
  await expect(button(page, 'Approve brief')).toBeVisible()
  await expect(button(page, 'Export brief')).toHaveCount(0)
  await navigate(page, 'Decisions')
  const status = page.getByLabel('Decision status')
  await status.selectOption({ label: 'On hold' })
  await expect(page.getByText('Nothing here yet')).toBeVisible()
  await status.selectOption('invalidated')
  await page.locator('.decision-row').click()
  await expect(modal.getByRole('alert')).toContainText('Supporting evidence changed')
  await expect(modal).not.toContainText('Sample decision')
  await expect(button(modal, 'Mark as shipped')).toHaveCount(0)
})

test('keyboard can cancel shipment, then move directly into an outcome and correct blank next steps', async ({
  page,
}) => {
  await logDecision(page, 'test')
  const modal = dialog(page)
  const ship = button(modal, 'Mark as shipped')
  const cancel = button(modal, 'Cancel')
  await ship.press('Enter')
  await expect(cancel).toBeFocused()
  await cancel.press('Space')
  await expect(ship).toBeFocused()
  await ship.press('Enter')
  await button(modal, 'Confirm shipment').press('Enter')
  const review = button(modal, 'Record outcome')
  await expect(review).toBeFocused()
  await review.press('Enter')
  const result = modal.locator('[name=result]')
  await expect(result).toBeFocused()
  await result.fill('Downloads still failed')
  await modal.getByLabel('Next step').fill('   ')
  await button(modal, 'Save outcome').press('Enter')
  await expect(modal.getByRole('alert')).toContainText('next step')
  await modal.getByLabel('Next step').fill('Check a second cohort')
  await button(modal, 'Save outcome').press('Enter')
  await expect(review).toBeFocused()
  await expect(modal).toContainText('Check a second cohort')
})

test('decision drafts survive changing choices, and a monitoring check-in can be corrected with history', async ({
  page,
}) => {
  await page.setViewportSize(phone)
  await button(page, 'Review finding').click()
  await button(page, 'Log decision').click()
  const modal = dialog(page)
  const option = modal.getByRole('combobox')
  await option.selectOption('watch')
  const nextDate = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10)
  const owner = modal.getByLabel('Owner')
  await owner.fill('Meera')
  await modal.getByLabel('Next check-in').fill(nextDate)
  await modal.getByLabel('What to monitor').fill('Check correction costs on Fridays.')
  await modal.locator('[name=notes]').fill('Only a few reports so far.')
  await option.selectOption('hold')
  await expect(modal.getByLabel('Reason')).toHaveValue('Only a few reports so far.')
  await option.selectOption('watch')
  page.once('dialog', (prompt) => prompt.dismiss())
  await page.goBack()
  await expect(modal.getByLabel('What to monitor')).toHaveValue('Check correction costs on Fridays.')
  await option.selectOption('interview')
  await modal.getByLabel('Who to interview').fill('Creators who ran out of credits.')
  await option.selectOption('test')
  await expect(modal.getByLabel('Success metric')).toBeVisible()
  await option.selectOption('interview')
  await expect(modal.getByLabel('Who to interview')).toHaveValue('Creators who ran out of credits.')
  await option.selectOption('watch')
  await expect(owner).toHaveValue('Meera')
  await expect(modal.getByLabel('What to monitor')).toHaveValue('Check correction costs on Fridays.')
  await expect(modal.getByLabel('Next check-in')).toHaveValue(nextDate)
  await button(modal, 'Save decision').click()
  await page.locator('.decision-row').first().click()
  await expect(button(modal, 'Mark as shipped')).toHaveCount(0)
  await button(modal, 'Record check-in').click()
  await modal.getByLabel('What changed?').fill('Fewer reports this week.')
  await modal.getByLabel('Result count').fill('4')
  await modal.getByLabel('Eligible total').fill('8')
  await checkWidth(page)
  await button(modal, 'Save check-in').click()
  await expect(modal).toContainText('4 of 8 · 50.0%')
  await expect(modal.locator('.checkpoints')).toHaveCount(0)
  await button(modal, 'Correct decision').click()
  await option.selectOption('dismiss')
  await modal.getByLabel('Reason').fill('Duplicate request.')
  await button(modal, 'Save correction').click()
  await expect(modal.locator('.eyebrow')).toContainText('Dismissed')
  await page.reload()
  await page.locator('.decision-row').first().click()
  await expect(modal.getByText('Duplicate request.')).toBeVisible()
  await expect(button(modal, 'Record check-in')).toHaveCount(0)
  await modal.getByText('Correction history (1)').click()
  await expect(modal.getByText('Check correction costs on Fridays.')).toBeVisible()
  await expect(modal.getByText('Fewer reports this week.')).toBeVisible()
  await checkWidth(page)
})

test('the launch date controls reminders and can be corrected without erasing the previous launch', async ({
  page,
}) => {
  await logDecision(page, 'test')
  const modal = dialog(page)
  await button(modal, 'Mark as shipped').click()
  const date = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
  await modal.getByLabel('Launch date').fill(date(2))
  await button(modal, 'Confirm shipment').click()
  await expect(modal.locator('input:invalid')).toHaveCount(1)
  await modal.getByLabel('Launch date').fill(date(-12))
  await button(modal, 'Confirm shipment').click()
  await expect(modal.locator('.checkpoints > div').first()).toContainText('Due')
  await button(modal, 'Correct decision').click()
  await modal.getByLabel('Launch date').fill(date(-1))
  await button(modal, 'Save correction').click()
  await expect(modal.locator('.checkpoints > div').first()).toContainText('Scheduled')
  await modal.getByText('Correction history (1)').click()
  await expect(modal.getByText('Shipped', { exact: true })).toHaveCount(2)
})

test('editing a cited app version previews the impact and links back to the permitted decision', async ({
  page,
}) => {
  await logDecision(page, 'watch')
  const modal = dialog(page)
  const title = await modal.locator('h2').innerText()
  await page.keyboard.press('Escape')
  await navigate(page, 'Customer evidence')
  await page.getByLabel('Search evidence').fill('afraid I will spend all my credits')
  await page.locator('.record').first().click()
  await button(modal, 'Edit').click()
  await modal.getByText('Source details').click()
  await modal.locator('[name=version]').fill('1.0.1')
  await expect(modal).toContainText('Changed · App version')
  await expect(modal).toContainText(title)
  await expect(modal).toContainText('preserves decision history')
  await button(modal, 'Save changes').click()
  await page
    .getByRole('button', { name: 'Review decision · ' + title })
    .first()
    .click()
  await expect(modal).toContainText('Sample decision watch')
  await expect(modal).toContainText('App version · Revision 2')
  await button(modal, 'Review current finding').click()
  await expect(button(modal, 'Log decision')).toBeVisible()
})
