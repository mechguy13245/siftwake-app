import { expect, test, type Page } from '@playwright/test'
import { gnomePolicy } from '../lib/gnome'
import { blank, date } from '../lib/server/example'
import type { Snapshot } from '../lib/types'

// Isolate setup from the studio database, the daily scheduler and the public feed.
async function openSources(page: Page, name: string, rivals: string[]) {
  const workspace = blank('gnome-ui', {
    name,
    competitors: rivals.map((name) => ({ name, job: '' })),
    question: 'What makes photo editing difficult?',
    country: 'US',
    due: date(7),
    options: '',
  })
  const data: Snapshot = {
    workspace,
    user: { name: 'Test owner', role: 'owner', local: true },
    workspaces: [{ id: workspace.id, name, demo: false }],
  }
  const changes: Record<string, unknown>[] = []
  await page.route('https://discourse.gnome.org/**', (route) => route.abort())
  await page.route('**/api/studio*', (route) => {
    const request = route.request()
    if (request.method() === 'GET') return route.fulfill({ json: data })
    const change = request.postDataJSON()
    changes.push(change)
    if (change.action === 'source') {
      workspace.sources.push({ ...change, id: 'support', enabled: true })
      workspace.configStatus.support = true
    }
    return route.fulfill({ json: { data } })
  })
  await page.goto('/#sources')
  await page.getByRole('button', { name: 'Add source' }).click()
  return changes
}

test('GNOME guides owners to the research focus when neither supported product is tracked', async ({
  page,
}) => {
  await openSources(page, 'Photo Editor', ['GIMP plugin'])
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Provider').selectOption('gnome')
  await expect(dialog.getByLabel('Product')).toBeDisabled()
  await expect(dialog).toContainText('Add GIMP or Shotwell')
  await expect(dialog.getByRole('button', { name: 'Add source' })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Edit research focus' }).click()
  await expect(dialog).toHaveAccessibleName('Edit research focus')
  await expect(dialog.getByRole('button', { name: 'Add competitor' })).toBeVisible()
})

test('GNOME setup and policy edits require product-specific consent and keep sampled topics in-app', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const changes = await openSources(page, 'gImP', ['Photo Editor', 'Shotwell'])
  const dialog = page.getByRole('dialog')
  const provider = dialog.getByLabel('Provider')
  const product = dialog.getByRole('combobox', { name: 'Product', exact: true })
  const policy = dialog.getByLabel('Agreement or permission reference')
  const retention = dialog.getByLabel('Retention in days')
  const consent = dialog.getByLabel(/I confirm/)
  const config = dialog.locator('input[name=configKey]')
  const save = dialog.getByRole('button', { name: 'Add source' })
  const restricted = async () => {
    await expect(dialog.getByRole('checkbox')).toHaveCount(1)
    await expect(consent).not.toBeChecked()
    await expect(consent).toHaveAttribute('required')
    await expect(policy).toHaveAttribute('readonly')
    await expect(policy).toHaveValue(gnomePolicy)
    await expect(retention).toHaveAttribute('max', '180')
    await expect(config).toHaveAttribute('type', 'hidden')
    await expect(dialog).not.toContainText(/prefix|administrator|credentials/i)
  }
  await consent.check()
  await provider.selectOption('gnome')
  await restricted()
  await expect(product.locator('option')).toHaveText(['gImP', 'Shotwell'])
  await expect(config).toHaveValue('GNOME_GIMP')
  await expect(dialog.getByLabel('Source name')).toHaveValue('gImP support topics')
  await expect(dialog).toContainText('rolling sample of up to 30')
  await expect(dialog).toContainText('Country is unknown')
  await expect(dialog.getByRole('link', { name: 'Terms of service' })).toHaveAttribute(
    'href',
    'https://discourse.gnome.org/tos',
  )
  await expect(dialog.getByRole('link', { name: 'CC BY-SA 4.0' })).toHaveAttribute(
    'href',
    'https://creativecommons.org/licenses/by-sa/4.0/',
  )
  await consent.check()
  await product.selectOption('Shotwell')
  await restricted()
  await expect(config).toHaveValue('GNOME_SHOTWELL')
  await expect(dialog.getByLabel('Source name')).toHaveValue('Shotwell support topics')
  await expect(dialog.getByRole('link', { name: 'GNOME Discourse' })).toHaveAttribute(
    'href',
    'https://discourse.gnome.org/tag/shotwell',
  )
  await save.click()
  expect(changes).toHaveLength(0)
  await consent.check()
  await retention.fill('181')
  await save.click()
  expect(changes).toHaveLength(0)
  await retention.fill('180')
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await save.click()
  const row = page.locator('.ctrl-row').filter({ hasText: 'Shotwell support topics' })
  await expect(row).toContainText('180 days · In-app only')
  await expect(row).not.toContainText('GNOME_SHOTWELL')
  await expect(row.getByRole('button', { name: 'Sync' })).toBeEnabled()
  expect(changes[0]).toMatchObject({
    action: 'source',
    product: 'Shotwell',
    provider: 'gnome',
    configKey: 'GNOME_SHOTWELL',
    policy: gnomePolicy,
    authorized: true,
    complete: false,
    exportAllowed: false,
    retentionDays: 180,
  })
  await row.getByRole('button', { name: 'Policy' }).click()
  await restricted()
  await retention.fill('60')
  await consent.check()
  await dialog.getByRole('button', { name: 'Save policy' }).click()
  await expect(dialog).toHaveCount(0)
  expect(changes[1]).toMatchObject({
    action: 'policy',
    id: 'support',
    policy: gnomePolicy,
    authorized: true,
    complete: false,
    exportAllowed: false,
    retentionDays: 60,
  })

  await page.getByRole('button', { name: 'Add source' }).click()
  await provider.selectOption('gnome')
  await provider.selectOption('apple')
  await expect(product.locator('option')).toHaveText(['gImP'])
  await expect(dialog.getByLabel('Server environment prefix')).toBeVisible()
  await expect(dialog.getByLabel(/includes all written reviews/)).toBeVisible()
  await expect(dialog.getByLabel(/also permits downloading/)).toBeVisible()
  await expect(policy).toBeEditable()
  await expect(policy).toHaveValue('')
  await expect(retention).toHaveAttribute('max', '365')
  await provider.selectOption('reddit')
  await expect(product.locator('option')).toHaveText(['gImP', 'Photo Editor', 'Shotwell'])
  await expect(dialog.getByLabel(/includes all written reviews/)).toHaveCount(0)
})
