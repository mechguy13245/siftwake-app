import { expect, test, type Locator, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog')
const field = (page: Page, name: string) => dialog(page).locator(`[name="${name}"]`)
const rows = (page: Page) => page.locator('.inbox .record')
const consent = (page: Page) => dialog(page).getByRole('checkbox')
const day = (ago = 0) => new Date(Date.now() - ago * 86400000).toISOString().slice(0, 10)
const rival = 'Paper Kite'
const header = 'text,product,kind,date,externalId'
const kinds = {
  review: 'App review',
  support: 'Support',
  interview: 'Interview',
  survey: 'Survey',
  event: 'Observed event',
  release: 'Release',
  social: 'Social post',
}

async function navigate(page: Page, name: string) {
  const menu = button(page, 'Open navigation')
  if (await menu.isVisible()) await menu.click()
  await page.locator('button.nav-item:visible').filter({ hasText: name }).click()
  await expect(page.locator('h1')).toHaveText(name)
}

// Each test owns a fresh private workspace and uses the local test server only.
async function workspace(page: Page, withCompetitor = false) {
  const name = 'QA Paper ' + randomUUID().slice(0, 8)
  await page.goto('/')
  await page.locator('.workspace-switch:visible, .mobile-switch:visible').click({ timeout: 25000 })
  await dialog(page).getByText('New workspace').click()
  await button(dialog(page), 'Set up manually').click()
  await field(page, 'name').fill(name)
  await field(page, 'country').fill('US')
  await field(page, 'question').fill('Can artists export a draft?')
  await button(page, 'Create workspace').click()
  await expect(page.getByText('See who’s building in your space')).toBeVisible()
  if (withCompetitor) {
    await navigate(page, 'Competitors')
    await button(page, 'Edit research focus').click()
    await button(page, 'Add competitor').click()
    await dialog(page).getByPlaceholder('Product name').fill(rival)
    await dialog(page).getByPlaceholder('Task to compare').fill('Export a drawing')
    await button(page, 'Save research focus').click()
    await expect(dialog(page)).toHaveCount(0)
  }
  await navigate(page, 'Customer evidence')
  await expect(page.getByText('No customer feedback yet')).toBeVisible()
  return name
}

async function add(page: Page, text: string) {
  await button(page, 'Add evidence').click()
  await field(page, 'text').fill(text)
}

async function save(page: Page, edit = false) {
  await consent(page).check()
  await button(dialog(page), edit ? 'Save changes' : 'Save evidence').click()
  await expect(dialog(page)).toHaveCount(0)
}

async function csvEditor(page: Page) {
  await button(page, 'Add evidence').click()
  await button(dialog(page), 'Import CSV').click()
  return dialog(page).getByPlaceholder('text,product,kind,date')
}

async function submitCsv(page: Page) {
  await consent(page).check()
  await dialog(page).locator('[type=submit]').click()
  await expect(dialog(page)).toHaveAccessibleName('Import report')
}

async function remove(page: Page, text: string) {
  await rows(page).filter({ hasText: text }).click()
  await button(dialog(page), 'Delete').click()
  await expect(dialog(page)).toContainText('This action cannot be undone.')
  await expect(dialog(page).locator('blockquote')).toContainText(text)
  await button(dialog(page), 'Delete evidence').click()
  await expect(dialog(page)).toHaveCount(0)
}

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error
  })
})

test('create, inspect, edit and remove all seven feedback types', async ({ page }) => {
  test.setTimeout(100_000)
  const name = await workspace(page, true)
  const modal = dialog(page)
  for (const [kind, label] of Object.entries(kinds)) {
    await test.step(label, async () => {
      const text = 'I could not export the final drawing. ' + label
      await add(page, text)
      await field(page, 'kind').selectOption(kind)
      if (kind === 'event') {
        await expect(field(page, 'product').locator('option')).toHaveText([name])
        await field(page, 'numerator').fill('0')
        await field(page, 'denominator').fill('8')
      } else {
        await field(page, 'product').selectOption(rival)
      }
      await field(page, 'country').fill('gb')
      await field(page, 'date').fill(day(1))
      await modal.getByText('Source details').click()
      await field(page, 'language').fill('en-gb')
      await field(page, 'version').fill('1.2.3')
      await field(page, 'url').fill('https://example.invalid/source?id=42&tracking=remove#hidden')
      if (kind !== 'event') await field(page, 'rating').selectOption('4')
      else await expect(field(page, 'rating')).toHaveCount(0)
      await save(page)
      await expect(rows(page)).toHaveCount(1)
      await expect(rows(page)).toContainText(label)
      await rows(page).click()
      await expect(modal).toContainText(kind === 'event' ? name : rival)
      await expect(modal).toContainText('GB · en-GB · v1.2.3')
      await expect(modal).toContainText('Revision 1')
      await expect(modal).toContainText(kind === 'event' ? '0 of 8 observed · 0.0%' : '4/5')
      const link = modal.getByRole('link', { name: 'View source' })
      await expect(link).toHaveAttribute('href', 'https://example.invalid/source?id=42')
      await expect(link).toHaveAttribute('target', '_blank')
      if (kind === 'review') {
        await page
          .context()
          .route('https://example.invalid/**', (route) =>
            route.fulfill({ contentType: 'text/plain', body: 'Synthetic review citation' }),
          )
        const popup = page.waitForEvent('popup')
        await link.click()
        const citation = await popup
        await expect(citation.locator('body')).toContainText('Synthetic review citation')
        await citation.close()
      }
      await button(modal, 'Edit').click()
      await expect(field(page, 'text')).toHaveValue(text)
      await expect(field(page, 'kind')).toHaveValue(kind)
      await expect(field(page, 'date')).toHaveValue(day(1))
      await expect(consent(page)).not.toBeChecked()
      await field(page, 'text').fill(text + ' Corrected')
      if (kind === 'event') await field(page, 'numerator').fill('3')
      await modal.getByText('Source details').click()
      await field(page, 'url').fill('')
      if (kind !== 'event') await field(page, 'rating').selectOption('')
      await save(page, true)
      await rows(page).click()
      await expect(modal).toContainText('Revision 2')
      await expect(modal.getByRole('link')).toHaveCount(0)
      await expect(modal.locator('.rating')).toHaveCount(0)
      if (kind === 'event') await expect(modal).toContainText('3 of 8 observed · 37.5%')
      await button(modal, 'Close dialog').click()
      await remove(page, text + ' Corrected')
      await expect(page.getByText('No customer feedback yet')).toBeVisible()
    })
  }
  await page.reload()
  await expect(page.getByText('No customer feedback yet')).toBeVisible()
})

test('empty, malformed and future input, event constraints, consent and recovery', async ({ page }) => {
  await workspace(page)
  const modal = dialog(page)
  await add(page, '')
  const submit = button(modal, 'Save evidence')
  await expect(submit).toBeDisabled()
  await consent(page).check()
  const invalid = async (name: string, value: string) => {
    await field(page, name).fill(value)
    await submit.click()
    await expect(field(page, name)).toBeFocused()
    expect(await field(page, name).evaluate((el) => el.matches(':invalid'))).toBe(true)
  }
  await invalid('text', '')
  await field(page, 'text').fill('A synthetic test event')
  await invalid('date', day(-2))
  await field(page, 'date').fill(day())
  await invalid('country', '1x')
  await field(page, 'country').fill('ca')
  await modal.getByText('Source details').click()
  await invalid('url', 'http://example.invalid/notes')
  await field(page, 'url').fill('')
  for (const name of ['version', 'language']) {
    await field(page, name).fill('bad@value')
    await submit.click()
    await expect(modal.getByRole('alert')).toContainText('Invalid ' + name)
    await field(page, name).fill('')
  }
  await field(page, 'kind').selectOption('event')
  await invalid('numerator', '-1')
  await invalid('numerator', '2.5')
  await field(page, 'numerator').fill('5')
  await invalid('denominator', '0')
  await field(page, 'denominator').fill('4')
  await submit.click()
  await expect(modal.getByRole('alert')).toHaveText('The event count cannot exceed the total.')
  await field(page, 'denominator').fill('5')
  await submit.click()
  await rows(page).click()
  await expect(modal).toContainText('5 of 5 observed · 100.0%')
})

test('keyboard entry, Escape, cancel and outside dismissal do not write changes', async ({ page }) => {
  await workspace(page)
  const modal = dialog(page)
  await button(page, 'Add evidence').press('Enter')
  await expect(field(page, 'text')).toBeFocused()
  await field(page, 'text').fill('Discard this draft')
  await page.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)
  await add(page, 'Dismiss without saving')
  await page.mouse.click(4, 4)
  await expect(modal).toHaveCount(0)
  await add(page, 'Keep this drawing')
  await save(page)
  await rows(page).press('Enter')
  await button(modal, 'Edit').press('Enter')
  await field(page, 'text').fill('This edit should be discarded')
  await button(modal, 'Cancel').click()
  await rows(page).press('Space')
  await button(modal, 'Delete').click()
  await button(modal, 'Cancel').click()
  await csvEditor(page)
  await button(modal, 'Cancel').click()
  await page.reload()
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page)).toContainText('Keep this drawing')
})

test('a single-record draft survives switching import modes and event type', async ({ page }) => {
  const name = await workspace(page, true)
  const modal = dialog(page)
  await add(page, 'Do not lose this draft')
  await field(page, 'kind').selectOption('review')
  await field(page, 'product').selectOption(rival)
  await field(page, 'country').fill('IN')
  await modal.getByText('Source details').click()
  await field(page, 'rating').selectOption('2')
  await consent(page).check()
  await button(modal, 'Import CSV').click()
  await expect(consent(page)).not.toBeChecked()
  await modal.getByPlaceholder('text,product,kind,date').fill(header)
  await button(modal, 'Single record').click()
  await expect(field(page, 'text')).toHaveValue('Do not lose this draft')
  await expect(field(page, 'country')).toHaveValue('IN')
  await field(page, 'kind').selectOption('event')
  await expect(field(page, 'product')).toHaveValue(name)
  await field(page, 'kind').selectOption('review')
  await expect(field(page, 'product')).toHaveValue(rival)
  await expect(field(page, 'rating')).toHaveValue('2')
  await button(modal, 'Import CSV').click()
  await expect(modal.getByPlaceholder('text,product,kind,date')).toHaveValue(header)
})

test('deleting the final result for a product cannot leave an invisible filter', async ({ page }) => {
  await workspace(page, true)
  await add(page, 'Retain this internal note')
  await save(page)
  await add(page, 'Remove this competitor note')
  await field(page, 'product').selectOption(rival)
  await save(page)
  const product = page.getByLabel('All products')
  await product.selectOption(rival)
  await expect(rows(page)).toHaveCount(1)
  await remove(page, 'competitor note')
  await expect(product).toHaveValue('')
  await expect(rows(page)).toContainText('Retain this internal note')
  await page.getByRole('searchbox').fill('internal')
  await remove(page, 'internal note')
  await add(page, 'Fresh replacement')
  await save(page)
  await expect(rows(page)).toContainText('Fresh replacement')
})

async function chooseCsv(page: Page, buffer: Buffer) {
  const chooser = page.waitForEvent('filechooser')
  await button(dialog(page), 'Choose CSV file').click()
  await (await chooser).setFiles({ name: 'observations.csv', mimeType: 'text/csv', buffer })
}

test('download a template, upload quoted rows, fix errors, deduplicate and update by ID', async ({
  page,
}) => {
  const name = await workspace(page, true)
  const modal = dialog(page)
  const paste = await csvEditor(page)
  await modal.getByText('Example CSV row and accepted values').click()
  await expect(modal.locator('.csv-example')).toContainText('"' + name + '",review,' + day())
  await expect(modal).toContainText('Automatic analysis covers English only')
  await expect(modal).toContainText('YYYY-MM-DD')
  await expect(modal).toContainText(rival)
  const download = page.waitForEvent('download')
  await modal.getByRole('link', { name: 'Template' }).click()
  const template = await download
  expect(template.suggestedFilename()).toBe('siftwake-evidence.csv')
  const columns = await readFile(await template.path(), 'utf8')
  expect(columns).toBe(header + ',country,language,version,rating,url,numerator,denominator\n')
  const review = `"Quick, easy export",${rival},review,${day()},r1,IN,en,1.0,5,,,\n`
  const event = `Observed exports,${name},event,${day()},r2,US,en,2,,,3,4\n`
  const csv = columns + review + event
  await chooseCsv(page, Buffer.from(csv + 'too,few,fields\n' + event.replace(name, rival)))
  await expect(paste).toHaveAccessibleName('observations.csv')
  await expect(paste).toHaveValue(/Quick, easy export/)
  await submitCsv(page)
  await expect(modal).toContainText('Some records were skipped')
  await expect(modal).toContainText('2 accepted · 0 updated · 0 duplicates')
  await expect(modal).toContainText('1 in US · 1 in other markets · 0 without a country')
  await expect(modal).toContainText('Only US records can support a test')
  await expect(modal).toContainText('Row 4: Unexpected column count.')
  await expect(modal).toContainText(/Row 5.*first-party product/)
  await button(modal, 'Correct CSV').click()
  await expect(paste).toHaveValue(/too,few,fields/)
  await paste.fill(csv)
  await expect(paste).toHaveAccessibleName('Paste CSV')
  await submitCsv(page)
  await expect(modal).toContainText('0 accepted · 0 updated · 2 duplicates · 2 total in workspace')
  await button(modal, 'Done').click()
  await expect(rows(page)).toHaveCount(2)
  await rows(page).filter({ hasText: 'Observed exports' }).click()
  await expect(modal).toContainText('3 of 4 observed · 75.0%')
  await button(modal, 'Close dialog').click()
  await csvEditor(page)
  await chooseCsv(page, Buffer.from(csv.replace('Quick, easy export', 'Corrected, quoted review')))
  await submitCsv(page)
  await expect(modal).toContainText('Import complete')
  await expect(modal).toContainText('0 accepted · 1 updated · 1 duplicates')
  await button(modal, 'Done').click()
  await page.reload()
  await expect(rows(page)).toHaveCount(2)
  await rows(page).filter({ hasText: 'Corrected, quoted review' }).click()
  await expect(modal).toContainText('Revision 2')
})

test('reject invalid CSV, report row errors and let users correct them', async ({ page }) => {
  const name = await workspace(page)
  const modal = dialog(page)
  const paste = await csvEditor(page)
  await consent(page).check()
  await expect(modal.locator('[type=submit]')).toBeDisabled()
  const invalid = [
    ['text,product,kind,kind', 'Each header must appear once'],
    [header, 'Include between 1 and 500'],
    [header + '\n"broken', 'Check quotes and row lengths'],
    [header + '\nBad date,' + name + ',review,2099-12-01,1', 'Future dates are not accepted'],
    [header + '\nBad type,' + name + ',video,' + day() + ',1', 'Invalid kind'],
    [header + ',rating\nBad score,' + name + ',review,' + day() + ',1,7', 'Rating must be a whole number'],
  ]
  for (const [csv, error] of invalid) {
    await paste.fill(csv)
    await submitCsv(page)
    await expect(modal).toContainText('Import failed')
    await expect(modal).toContainText(error)
    await button(modal, 'Correct CSV').click()
    await expect(paste).toHaveValue(csv)
  }
  await button(modal, 'Cancel').click()
  await expect(page.getByText('No customer feedback yet')).toBeVisible()
})

test('an oversized replacement cannot accidentally import the previous CSV', async ({ page }) => {
  const name = await workspace(page)
  const paste = await csvEditor(page)
  const modal = dialog(page)
  const valid = header + '\nDraft,' + name + ',interview,' + day() + ',1'
  await chooseCsv(page, Buffer.from(valid))
  await expect(paste).toHaveValue(valid)
  await consent(page).check()
  await chooseCsv(page, Buffer.alloc(3_000_001, 65))
  await expect(modal.getByRole('alert')).toContainText('3 MB')
  await expect(paste).toHaveValue(valid)
  await expect(consent(page)).not.toBeChecked()
  await consent(page).check()
  await expect(modal.locator('[type=submit]')).toBeDisabled()
  await chooseCsv(page, Buffer.from(valid))
  await expect(modal.getByRole('alert')).toHaveCount(0)
  await submitCsv(page)
  await expect(modal).toContainText('1 accepted')
  await expect(modal).toContainText('1 without a country')
})

test('intersect product, type, sentiment and source filters, search metadata and paginate', async ({
  page,
}) => {
  const name = await workspace(page, true)
  const modal = dialog(page)
  const paste = await csvEditor(page)
  const batch = Array.from(
    { length: 31 },
    (_, i) => `Archive note ${i},${name},interview,${day(i + 2)},a${i},US,en,`,
  )
  const review = `The export failed,${rival},review,${day()},review1,DE,de-DE,v42`
  await paste.fill([header + ',country,language,version', ...batch, review].join('\n'))
  await submitCsv(page)
  await expect(modal).toContainText('32 accepted')
  await button(modal, 'Done').click()
  await expect(rows(page)).toHaveCount(30)
  await expect(rows(page).first()).toContainText('The export failed')
  await button(page, 'Show 2 more').click()
  await expect(rows(page)).toHaveCount(32)
  await expect(rows(page).last()).toContainText('Archive note 30')
  const search = page.getByRole('searchbox')
  for (const term of ['  EXPort FaIled ', 'DE-de', 'v42', 'Paper Kite']) {
    await search.fill(term)
    await expect(rows(page)).toHaveCount(1)
    await expect(rows(page)).toContainText('The export failed')
  }
  await page.getByLabel('All products').selectOption(rival)
  await page.getByLabel('All types').selectOption('review')
  await page.getByLabel('All sources').selectOption('manual')
  await search.fill('')
  await expect(rows(page)).toHaveCount(1)
  const tone = (await rows(page).locator('.chip').innerText()).toLowerCase()
  for (const value of ['negative', 'mixed', 'neutral', 'positive', 'unclassified']) {
    await page.getByLabel('All sentiment').selectOption(value)
    await expect(rows(page)).toHaveCount(value === tone ? 1 : 0)
  }
  await search.fill('Never-matched keyword')
  await expect(page.getByText('No matching records')).toBeVisible()
  await button(page, 'Reset filters').click()
  await expect(search).toHaveValue('')
  await expect(rows(page)).toHaveCount(30)
  await expect(button(page, 'Reset filters')).toHaveCount(0)
})

test('a failed save preserves input and permits one successful retry', async ({ page }) => {
  await workspace(page)
  const modal = dialog(page)
  await add(page, 'Retain this text on a network error')
  await page.route('**/api/studio', (route) => route.abort('failed'), { times: 1 })
  await consent(page).check()
  await button(modal, 'Save evidence').click()
  await expect(modal.getByRole('alert')).toContainText('Could not reach the studio')
  await expect(field(page, 'text')).toHaveValue('Retain this text on a network error')
  await save(page)
  await expect(rows(page)).toHaveCount(1)
  await add(page, 'Retain this text on a network error')
  await save(page)
  await expect(page.getByRole('status')).toContainText('Already in evidence')
  await expect(rows(page)).toHaveCount(1)
})

test.describe('touch input', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 640 } })
  test('add, filter, inspect, edit and delete on a small phone without horizontal scrolling', async ({
    page,
  }) => {
    const name = await workspace(page)
    const modal = dialog(page)
    const fits = async () => {
      await page.evaluate(() => document.fonts.ready)
      const clipping = await page.evaluate(() =>
        [document.documentElement, ...document.querySelectorAll('dialog[open],.inbox,.filters,.record')]
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.tagName + '.' + el.className + ' +' + (el.scrollWidth - el.clientWidth)),
      )
      expect(clipping).toEqual([])
    }
    await fits()
    await button(page, 'Add evidence').tap()
    await button(modal, 'Import CSV').tap()
    await expect(modal.getByRole('link', { name: 'Template' })).toBeVisible()
    await fits()
    await button(modal, 'Single record').tap()
    await field(page, 'text').fill('Mobile draft ' + 'z'.repeat(450))
    await field(page, 'kind').selectOption('event')
    await field(page, 'numerator').fill('2')
    await field(page, 'denominator').fill('3')
    await modal.getByText('Source details').tap()
    await field(page, 'language').fill('en')
    await fits()
    await consent(page).tap()
    await button(modal, 'Save evidence').tap()
    await expect(rows(page)).toHaveCount(1)
    await page.getByRole('searchbox').fill('Mobile')
    await page.getByLabel('All products').selectOption(name)
    await fits()
    await rows(page).tap()
    await expect(modal).toContainText('66.7%')
    await fits()
    await button(modal, 'Edit').tap()
    await field(page, 'text').fill('Mobile edit')
    await consent(page).tap()
    await button(modal, 'Save changes').tap()
    await expect(rows(page)).toContainText('Mobile edit')
    await page.setViewportSize({ width: 667, height: 375 })
    await fits()
    await rows(page).tap()
    await button(modal, 'Delete').tap()
    await fits()
    await button(modal, 'Delete evidence').tap()
    await expect(page.getByText('No customer feedback yet')).toBeVisible()
  })
})

test('open a saved record outside the filters and resolve an unsupported language review', async ({
  page,
}) => {
  const name = await workspace(page, true)
  const modal = dialog(page)
  await add(page, 'My export got stuck at 99%.')
  await field(page, 'product').selectOption(rival)
  await save(page)
  const search = page.getByRole('searchbox')
  const filter = page.getByLabel('All products')
  const sentiment = page.getByLabel('All sentiment')
  await search.fill('99%')
  await filter.selectOption(rival)
  const spanish = 'No puedo iniciar sesión después de restablecer mi contraseña.'
  await add(page, spanish)
  await expect(modal).toContainText('Automatic analysis covers English only')
  await field(page, 'product').selectOption(name)
  await modal.getByText('Source details').click()
  await field(page, 'language').fill('es')
  await save(page)
  await expect(page.getByText('Saved outside this view')).toBeVisible()
  await expect(rows(page)).toHaveCount(1)
  await button(page, 'View record').click()
  await expect(modal).toContainText(spanish)
  await expect(modal).toContainText('Needs review')
  await expect(modal).not.toContainText('Neutral')
  await button(modal, 'Close dialog').click()
  await expect(filter).toHaveValue(rival)
  await expect(search).toHaveValue('99%')
  await button(page, 'Reset filters').click()
  await sentiment.selectOption('neutral')
  await expect(rows(page).filter({ hasText: spanish })).toHaveCount(0)
  await sentiment.selectOption('review')
  await expect(rows(page)).toHaveCount(1)
  await search.fill('manual review')
  await rows(page).click()
  await button(modal, 'Classify record').click()
  await field(page, 'theme').selectOption('Account access')
  await field(page, 'sentiment').selectOption('negative')
  await button(modal, 'Save classification').click()
  await expect(modal).toHaveCount(0)
  await expect(rows(page)).toHaveCount(0)
  await button(page, 'View record').click()
  await expect(modal).toContainText('Account access')
  await expect(modal).toContainText('Negative')
  await expect(modal).toContainText('Classified by')
  await expect(modal).not.toContainText('Needs review')
  await button(modal, 'Close dialog').click()
  await button(page, 'Reset filters').click()
  await page.reload()
  await expect(rows(page).filter({ hasText: spanish })).toContainText('Negative')
})
