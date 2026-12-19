import { test, expect } from '@playwright/test'

test('owner can inspect the latest analysis and compare previous trace stages on mobile', async ({
  page,
}) => {
  await page.goto('/#report')
  const run = page.getByRole('button', { name: 'Run analysis', exact: true })
  await expect(run).toBeVisible({ timeout: 25000 })
  const approved = await page.getByRole('button', { name: 'Export brief' }).isVisible()
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/api/studio') && r.request().method() === 'POST',
  )
  await run.click()
  if (approved) await page.getByRole('dialog').getByRole('button', { name: 'Run analysis' }).click()
  const result = await response
  expect(result.ok()).toBe(true)
  const { data } = await result.json()
  expect(data.diagnostics.runs.length).toBeGreaterThan(1)
  await page.locator('button.nav-item:visible').filter({ hasText: 'Settings' }).click()
  const panel = page.getByRole('region', { name: 'AI evaluations' })
  await panel.getByText('AI evaluations', { exact: true }).click()
  await expect(panel).toContainText('Validation passed')
  await expect(panel).toContainText('Sample data')
  await expect(panel).toContainText('Findings cited')
  await expect(panel).toContainText('100%')
  await expect(panel).toContainText('Mastra Cloud')
  await panel.getByRole('button', { name: 'Trace history' }).click()
  const dialog = page.getByRole('dialog', { name: 'Trace history' })
  const select = dialog.getByRole('combobox', { name: 'Analysis run' })
  await expect(select).toBeFocused()
  const latest = await select.inputValue()
  expect(data.diagnostics.runs.some((r: { traceId: string }) => r.traceId === latest)).toBe(true)
  // Runs are listed by date and size; the trace ID itself sits under "Technical details".
  await expect(select.locator('option').first()).toHaveText(/^Latest · .+ · \d+ records$/)
  await expect(select.locator('option').first()).not.toContainText(latest.slice(0, 8))
  const trace = dialog.locator('code')
  await expect(trace).toBeHidden()
  await dialog.getByText('Technical details', { exact: true }).click()
  await expect(trace).toBeVisible()
  await expect(trace).toHaveText(latest)
  for (const stage of ['Analysis', 'Validation', 'Evaluation']) {
    await expect(dialog.getByText(stage, { exact: true })).toBeVisible()
  }
  await page.setViewportSize({ width: 360, height: 760 })
  await select.selectOption({ index: 1 })
  const earlier = await select.inputValue()
  expect(earlier).not.toBe(latest)
  await expect(trace).toHaveText(earlier)
  expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(1)
})
