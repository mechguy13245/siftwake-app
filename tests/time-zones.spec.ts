import { expect, test, type Locator } from '@playwright/test'
import { recordWrites, serve, websiteAccount } from './website-fixtures'

// Behind UTC, a calendar date read as a UTC-midnight timestamp would slip to the previous day.
test.use({ timezoneId: 'America/Los_Angeles' })

// The value paired with a term in a description list.
const fact = (root: Locator, term: string) =>
  root.locator('dt', { hasText: term }).locator('xpath=following-sibling::dd[1]')

test('timestamps read in the viewer’s zone without a label, while calendar dates never shift', async ({
  page,
}) => {
  const writes = recordWrites(page)
  const state = websiteAccount({ setup: true })
  state.workspace.product.due = '2030-11-23'
  // 03:00 UTC on Dec 19 is still the evening of Dec 18 in Los Angeles.
  state.workspace.discovery!.changes.push({
    id: 'change-evening',
    product: 'Trace Harbor',
    title: 'Pricing page redesigned',
    before: 'Three plans.',
    after: 'Two plans.',
    url: 'https://trace-harbor.example/pricing',
    detectedAt: '2026-12-19T03:00:00.000Z',
  })
  await serve(page, state)
  await page.goto('/')
  // 08:30 UTC is 12:30 AM in Los Angeles, printed without a zone abbreviation.
  await expect(page.getByText('Last checked', { exact: true }).locator('..')).toHaveText(
    'Last checked Dec 19, 2026, 12:30 AM',
  )
  await page
    .getByRole('group', { name: 'Landscape views' })
    .getByRole('button', { name: 'Updates', exact: true })
    .click()
  // Changes group by the viewer's local day, each with its local time.
  const days = page
    .getByRole('region', { name: /^What changed/ })
    .locator('ol')
    .first()
    .locator(':scope > li')
  await expect(days).toHaveCount(2)
  await expect(days.nth(0).locator('time[datetime="2026-12-19"]')).toHaveText('Dec 19, 2026')
  await expect(days.nth(0).locator('time[datetime="2026-12-19T08:30:00.000Z"]')).toHaveText('12:30 AM')
  await expect(days.nth(1).locator('time[datetime="2026-12-18"]')).toHaveText('Dec 18, 2026')
  await expect(days.nth(1).locator('time[datetime="2026-12-19T03:00:00.000Z"]')).toHaveText('7:00 PM')
  await expect(page.getByRole('main')).not.toContainText(/\b(UTC|PST|GMT)\b/)
  // A decision due date is a calendar day: it stays Nov 23 wherever the viewer is.
  await page.locator('button.nav-item').filter({ hasText: 'Competitors' }).click()
  await expect(fact(page.getByRole('region', { name: 'Research focus' }), 'Decision due')).toHaveText(
    'Nov 23, 2030',
  )
  expect(writes).toEqual([])
})
