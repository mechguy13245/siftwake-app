import { expect, test, type Locator, type Page } from '@playwright/test'
import { date } from '../lib/server/example'
import type { Snapshot } from '../lib/types'
import { recordWrites, serve, websiteAccount, workspaceId } from './website-fixtures'

const button = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true })
const navItem = (page: Page, label: string) => page.locator('button.nav-item').filter({ hasText: label })
const setupForm = (page: Page) => page.getByRole('region', { name: 'Set up customer research', exact: true })

async function landedOnSetup(page: Page) {
  await expect(page.locator('h1')).toHaveText('Customer evidence')
  await expect(page).toHaveURL(new RegExp('#evidence\\?workspace=' + workspaceId + '$'))
  await expect(setupForm(page)).toBeVisible()
  await expect(page.locator('input[name="country"]')).toBeFocused()
}

test('every set-up shortcut opens the form in Customer evidence with the market focused', async ({
  page,
}) => {
  const writes = recordWrites(page)
  await serve(page, websiteAccount())
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Go deeper with customer research' })).toBeVisible()
  // The evidence count and import shortcut wait until customer research exists.
  await expect(navItem(page, 'Customer evidence')).toHaveAccessibleName('Customer evidence')
  await button(page, 'Set up customer research').click()
  await landedOnSetup(page)
  await expect(button(page, 'Add evidence')).toHaveCount(0)
  for (const from of ['Decision brief', 'Sources', 'Settings']) {
    await navItem(page, from).click()
    await expect(page.locator('h1')).toHaveText(from)
    await expect(setupForm(page)).toHaveCount(0)
    await button(page.getByRole('main'), 'Set up customer research').click()
    await landedOnSetup(page)
  }
  // Opening Customer evidence directly shows the same form in place.
  await navItem(page, 'Overview').click()
  await navItem(page, 'Customer evidence').click()
  await expect(page.locator('h1')).toHaveText('Customer evidence')
  await expect(setupForm(page)).toBeVisible()
  await expect(setupForm(page)).toContainText('Website monitoring keeps running without this.')
  expect(writes).toEqual([])
})

test('saving the market and question starts customer research in place', async ({ page }) => {
  const state = websiteAccount()
  const changes: { action: string; product?: Snapshot['workspace']['product'] }[] = []
  await serve(page, state, async (route) => {
    const change = route.request().postDataJSON()
    changes.push(change)
    state.workspace.product = change.product
    delete state.workspace.setupRequired
    state.workspace.revision++
    return route.fulfill({ json: { data: state, message: 'Customer research is set up.' } })
  })
  await page.goto('/#evidence')
  const form = setupForm(page)
  const market = form.getByLabel('Market code')
  const question = form.getByLabel('Research question')
  await expect(form.getByLabel('Product name')).toHaveValue('Xpectra')
  await expect(market).toHaveValue('')
  await expect(question).toHaveValue('')
  // Options, the decision date and competitors wait behind "More options".
  const more = form.locator('details')
  await expect(more).not.toHaveAttribute('open')
  await expect(form.getByLabel('Decision due')).toBeHidden()
  await button(form, 'Start customer research').click()
  await expect(market).toBeFocused()
  expect(changes).toEqual([])

  await market.fill('Canada')
  await expect(form).toContainText('Canada · CA')
  await question.fill('Which test-data problem should we solve next?')
  await form.getByText('More options', { exact: true }).click()
  await expect(more).toHaveAttribute('open', '')
  await button(form, 'Add competitor').click()
  await form.getByText('More options', { exact: true }).click()
  await expect(more).not.toHaveAttribute('open')
  // An empty required field inside the collapsed options reopens them and takes focus.
  await button(form, 'Start customer research').click()
  await expect(more).toHaveAttribute('open', '')
  await expect(form.getByLabel('Competitor 1', { exact: true })).toBeFocused()
  expect(changes).toEqual([])
  await button(form, 'Remove competitor 1').click()
  await button(form, 'Start customer research').click()

  await expect(setupForm(page)).toHaveCount(0)
  await expect(page.locator('h1')).toHaveText('Customer evidence')
  await expect(page.getByRole('status')).toContainText('Customer research is set up.')
  await expect(page.getByText('No customer feedback yet')).toBeVisible()
  await expect(button(page, 'Add evidence')).toBeVisible()
  await expect(navItem(page, 'Customer evidence')).toHaveAccessibleName('Customer evidence , 0')
  expect(changes).toEqual([
    {
      action: 'product',
      workspace: workspaceId,
      revision: 1,
      product: {
        name: 'Xpectra',
        country: 'CA',
        question: 'Which test-data problem should we solve next?',
        due: date(7),
        options: '',
        competitors: [],
      },
    },
  ])
})

test('analysts can set up customer research; reviewers see that it is pending', async ({ page }) => {
  const writes = recordWrites(page)
  const state = websiteAccount({ role: 'analyst' })
  await serve(page, state)
  await page.goto('/#sources')
  await expect(page.locator('h1')).toHaveText('Sources')
  await button(page.getByRole('main'), 'Set up customer research').click()
  await landedOnSetup(page)
  await expect(button(setupForm(page), 'Start customer research')).toBeVisible()

  state.user.role = 'reviewer'
  await page.reload()
  await expect(page.locator('h1')).toHaveText('Customer evidence')
  await expect(setupForm(page)).toContainText('Ask the workspace owner to complete customer research setup.')
  await expect(setupForm(page).getByRole('textbox')).toHaveCount(0)
  await expect(button(page, 'Start customer research')).toHaveCount(0)
  await navItem(page, 'Sources').click()
  await expect(page.getByText('Ask the workspace owner to set up customer research.')).toBeVisible()
  await expect(button(page, 'Set up customer research')).toHaveCount(0)
  await navItem(page, 'Decision brief').click()
  await expect(button(page, 'Set up customer research')).toHaveCount(0)
  expect(writes).toEqual([])
})
