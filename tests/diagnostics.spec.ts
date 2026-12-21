import { expect, test } from '@playwright/test'
import { recordWrites, serve, websiteAccount } from './website-fixtures'

test('Settings explains website research runs in plain language and keeps raw codes under Technical details', async ({
  page,
}) => {
  const writes = recordWrites(page)
  await serve(page, websiteAccount())
  await page.goto('/#settings')
  await expect(page.locator('h1')).toHaveText('Settings')
  const panel = page.getByRole('region', { name: 'AI evaluations' })
  await panel.getByText('AI evaluations', { exact: true }).click()
  await expect(panel).toContainText('3 website research runs')
  const runs = page
    .getByRole('region', { name: 'Website discovery and monitoring' })
    .locator('details.eval-run')
  await expect(runs).toHaveCount(3)
  // The newest run opens first and reads as a sentence, step by step.
  const latest = runs.first()
  await expect(latest).toHaveAttribute('open', '')
  const summary = latest.locator('summary').first()
  await expect(summary).toContainText('Website check')
  await expect(summary).toContainText('Partial')
  await expect(latest).toContainText('A page could not be read · Reading monitored pages')
  await expect(latest.getByRole('listitem').first()).toContainText('Reading monitored pages')
  await expect(latest.getByRole('listitem').first()).toContainText('1 page unreadable')
  await expect(latest.getByRole('listitem').first()).toContainText('Failed')
  await expect(latest.getByRole('listitem').nth(1)).toContainText('Comparing with the baseline')
  // Raw failure codes, stage names and trace IDs are reachable but out of the way.
  const visible = await latest.innerText()
  for (const raw of ['read_failed', 'monitoring_read', 'c'.repeat(32)]) expect(visible).not.toContain(raw)
  const technical = latest.locator('details').filter({ hasText: 'Technical details' })
  await technical.getByText('Technical details', { exact: true }).click()
  await expect(technical.getByText('read_failed', { exact: true })).toBeVisible()
  await expect(technical.getByText('monitoring_read', { exact: true })).toBeVisible()
  await expect(technical.getByText('c'.repeat(32), { exact: true })).toBeVisible()
  await expect(technical).toContainText('Saved in this workspace. Cloud tracing is not configured.')
  await expect(runs.nth(2).locator('summary').first()).toContainText('Competitor search')
  await expect(runs.nth(2).locator('summary').first()).toContainText('Completed')
  expect(writes).toEqual([])
})
