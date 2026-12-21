import { expect, test, type Locator, type Page } from '@playwright/test'
import type { Overview } from '../lib/types'
import { baselineAt, recordWrites, serve, websiteAccount } from './website-fixtures'

const button = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true })
// The value paired with a term in a description list.
const fact = (root: Locator, term: string) =>
  root.locator('dt', { hasText: term }).locator('xpath=following-sibling::dd[1]')
const customerResearch: Overview = {
  evidence: 0,
  findings: 0,
  due: '2027-01-15',
  planned: 0,
  followUps: 0,
  issues: 0,
  approved: false,
  needsRefresh: false,
  country: '',
}

test('the studio portfolio leads each workspace with its saved website research', async ({ page }) => {
  const writes = recordWrites(page)
  const state = websiteAccount()
  state.workspaces.push(
    {
      id: 'partial-research',
      name: 'Rig Notes',
      demo: false,
      overview: {
        ...customerResearch,
        website: {
          status: 'partial',
          competitors: 0,
          changes: 0,
          monitoring: false,
          lastChecked: baselineAt,
        },
      },
    },
    {
      id: 'feedback-only',
      name: 'Framebox',
      demo: false,
      overview: {
        ...customerResearch,
        evidence: 12,
        findings: 3,
        planned: 1,
        country: 'US',
        top: 'Exports fail on long videos',
      },
    },
  )
  await serve(page, state)
  await page.goto('/')
  await button(page.getByRole('navigation', { name: 'Studio' }), 'Studio portfolio').click()
  const portfolio = page.getByRole('dialog', { name: 'Studio portfolio', exact: true })
  for (const [label, value] of [
    ['Private workspaces', '3'],
    ['Websites monitored', '1'],
    ['Competitors', '3'],
    ['Website changes', '1'],
  ])
    await expect(fact(portfolio, label)).toHaveText(value)
  await expect(portfolio).toContainText('2 with website research · 1 with customer feedback')

  const row = (name: string) =>
    portfolio.locator('.portfolio-row').filter({ has: button(page, 'Open private workspace, ' + name) })
  // Website research is saved research, never an empty workspace.
  await expect(row('Xpectra')).toContainText(
    '3 competitors · Monitoring on · Checked Dec 19 · 1 change since baseline',
  )
  await expect(row('Xpectra')).toContainText('Current')
  await expect(button(portfolio, 'Open private workspace, Xpectra')).toHaveAccessibleDescription(
    /3 competitors · Monitoring on · Checked Dec 19 · 1 change since baseline/,
  )
  await expect(row('Rig Notes')).toContainText('Partial results')
  await expect(row('Rig Notes')).toContainText('No competitors yet · Monitoring paused · Checked Dec 12')
  // Customer-research stats appear only where customer research exists.
  await expect(row('Xpectra')).not.toContainText('record')
  await expect(row('Framebox')).toContainText('Draft')
  await expect(row('Framebox')).toContainText('Exports fail on long videos')
  await expect(row('Framebox')).toContainText(
    '12 records · 3 findings · 1 planned · US · Decision due Jan 15, 2027',
  )
  await expect(row('Framebox')).not.toContainText('Monitoring')
  expect(writes).toEqual([])
})
