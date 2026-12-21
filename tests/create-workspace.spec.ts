import { expect, test, type Locator, type Page } from '@playwright/test'
import { blank, date } from '../lib/server/example'
import { research, serve, websiteAccount, workspaceId } from './website-fixtures'

const button = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true })
const invalid = async (field: Locator) =>
  expect(await field.evaluate((el) => el.matches(':invalid'))).toBe(true)

async function openCreate(page: Page) {
  await page.locator('.workspace-switch:visible, .mobile-switch:visible').click()
  await button(page.getByRole('dialog'), 'New workspace').click()
  const dialog = page.getByRole('dialog', { name: 'New workspace', exact: true })
  await expect(dialog).toBeVisible()
  return dialog
}

test('website-first creation needs only a website; optional details stay collapsed until needed', async ({
  page,
}) => {
  const state = websiteAccount({ setup: true })
  const requests: Record<string, unknown>[] = []
  await serve(page, state, async (route) => {
    requests.push(route.request().postDataJSON())
    state.workspace = { ...blank('created-from-website', state.workspace.product), discovery: research() }
    state.workspace.product = {
      ...state.workspace.product,
      country: 'IN',
      question: 'Which run fails first?',
    }
    state.workspaces.push({ id: state.workspace.id, name: 'Xpectra', demo: false })
    return route.fulfill({ json: { data: state } })
  })
  await page.goto('/')
  const dialog = await openCreate(page)
  const website = dialog.getByLabel('Website', { exact: true })
  await expect(website).toBeFocused()
  await expect(website).toHaveAttribute('required', '')
  await expect(website).toHaveAccessibleDescription(
    'We’ll identify your product, find competitors and start monitoring their websites.',
  )
  await expect(dialog.getByRole('list', { name: 'What you get' }).getByRole('listitem')).toHaveText([
    'Product profile',
    'Competitors',
    'Daily website checks',
  ])
  // Website research names the product itself, and never assumes a market.
  await expect(dialog.getByLabel('Product name')).toBeHidden()
  const details = button(dialog, 'Add customer research details (optional)')
  const country = dialog.getByLabel('Country code')
  const question = dialog.getByLabel('Decision question')
  await expect(details).toHaveAttribute('aria-expanded', 'false')
  await expect(country).toBeHidden()
  await expect(question).toBeHidden()

  // The browser blocks an empty submit on the website field.
  await button(dialog, 'Create workspace').click()
  await expect(website).toBeFocused()
  await invalid(website)
  expect(requests).toEqual([])
  // Text that is not a website is blocked too, with an example of what works.
  const problem = dialog.getByText('Enter a website such as example.com.', { exact: true })
  await website.fill('not a url')
  await button(dialog, 'Create workspace').click()
  await expect(website).toBeFocused()
  await invalid(website)
  await expect(problem).toBeVisible()
  await expect(website).toHaveAttribute('aria-invalid', 'true')
  await expect(website).toHaveAccessibleDescription(/^Enter a website such as example\.com\./)
  expect(requests).toEqual([])
  await website.fill('https://xpectraflow.com/pricing')
  await expect(problem).toHaveCount(0)
  await expect(website).not.toHaveAttribute('aria-invalid')

  await details.click()
  await expect(details).toHaveAttribute('aria-expanded', 'true')
  await expect(country).toHaveValue('')
  await expect(country).not.toHaveAttribute('required')
  await expect(question).not.toHaveAttribute('required')
  // An invalid detail inside the collapsed panel reopens it and takes focus instead of failing silently.
  await country.fill('Atlantis')
  await details.click()
  await expect(details).toHaveAttribute('aria-expanded', 'false')
  await website.fill('xpectraflow.com')
  await button(dialog, 'Create workspace').click()
  await expect(details).toHaveAttribute('aria-expanded', 'true')
  await expect(country).toBeFocused()
  await invalid(country)
  expect(requests).toEqual([])

  await country.fill('India')
  await question.fill('Which run fails first?')
  await button(dialog, 'Create workspace').click()
  await expect(dialog).toHaveCount(0)
  expect(requests).toEqual([
    {
      action: 'discoverCreate',
      workspace: workspaceId,
      revision: 1,
      url: 'xpectraflow.com',
      name: '',
      country: 'IN',
      question: 'Which run fails first?',
    },
  ])
  await expect(page).toHaveURL(/#brief\?workspace=created-from-website$/)
  await expect(page.getByRole('heading', { name: 'Xpectra', exact: true })).toBeVisible()
})

test('manual setup requires a name, market and question, keeps drafts and creates a workspace', async ({
  page,
}) => {
  const state = websiteAccount({ setup: true })
  const requests: Record<string, unknown>[] = []
  await serve(page, state, async (route) => {
    const request = route.request().postDataJSON()
    requests.push(request)
    if (requests.length < 3)
      return route.fulfill({ status: 503, json: { error: 'The studio is busy. Please retry.' } })
    state.workspace = blank('manual-created', {
      name: request.name,
      country: request.country,
      question: request.question,
      due: date(7),
      options: '',
      competitors: [],
    })
    state.workspaces.push({ id: state.workspace.id, name: request.name, demo: false })
    return route.fulfill({ json: { data: state, message: 'Workspace created' } })
  })
  await page.goto('/')
  const dialog = await openCreate(page)
  const website = dialog.getByLabel('Website', { exact: true })
  // Website checks belong to website mode: an unfinished address never blocks manual setup.
  await website.fill('not a url')
  await expect(dialog).toContainText('No website?')
  await button(dialog, 'Set up manually').click()
  const name = dialog.getByLabel('Product name')
  const country = dialog.getByLabel('Country code')
  const question = dialog.getByLabel('Decision question')
  await expect(name).toBeFocused()
  await expect(website).toBeHidden()
  await expect(button(dialog, 'Add customer research details (optional)')).toHaveCount(0)
  await expect(dialog).toContainText('Start customer research without a website.')
  for (const field of [name, country, question]) await expect(field).toHaveAttribute('required', '')
  await expect(country).toHaveValue('US')

  await button(dialog, 'Create workspace').click()
  await expect(name).toBeFocused()
  await invalid(name)
  await name.fill('Framebox')
  await country.fill('!')
  await question.fill('Can a user complete a revision?')
  await button(dialog, 'Create workspace').click()
  await expect(country).toBeFocused()
  await invalid(country)
  await expect(dialog).toContainText('Choose a valid country')
  expect(requests).toEqual([])

  // Switching modes keeps both drafts.
  await button(dialog, 'Use a website instead').click()
  await expect(website).toBeFocused()
  await expect(website).toHaveValue('not a url')
  await expect(dialog.getByText('Enter a website such as example.com.', { exact: true })).toBeVisible()
  await expect(button(dialog, 'Add customer research details (optional)')).toHaveAttribute(
    'aria-expanded',
    'true',
  )
  await expect(question).toHaveValue('Can a user complete a revision?')
  await button(dialog, 'Set up manually').click()
  await expect(name).toHaveValue('Framebox')
  await country.fill('in')
  await expect(dialog).toContainText('India · IN')

  // A failed request keeps the dialog and the draft, and returns focus to the first field.
  const failure = dialog.getByRole('alert')
  await button(dialog, 'Create workspace').click()
  await expect(failure).toHaveText('The studio is busy. Please retry.')
  await expect(name).toBeFocused()
  await expect(name).toHaveValue('Framebox')
  await expect(question).toHaveValue('Can a user complete a revision?')
  // The error belongs to the attempt that failed: switching modes hides it until the next submit.
  await button(dialog, 'Use a website instead').click()
  await expect(failure).toHaveCount(0)
  await button(dialog, 'Set up manually').click()
  await expect(failure).toHaveCount(0)
  await expect(website).toBeHidden()
  await button(dialog, 'Create workspace').click()
  await expect(failure).toHaveText('The studio is busy. Please retry.')
  await expect(name).toBeFocused()
  await button(dialog, 'Create workspace').click()
  await expect(dialog).toHaveCount(0)
  expect(requests).toHaveLength(3)
  expect(requests[1]).toEqual(requests[0])
  expect(requests[2]).toEqual(requests[0])
  expect(requests[0]).toEqual({
    action: 'create',
    workspace: workspaceId,
    revision: 1,
    name: 'Framebox',
    country: 'IN',
    question: 'Can a user complete a revision?',
  })
  await expect(page).toHaveURL(/#brief\?workspace=manual-created$/)
  await expect(page.getByRole('heading', { name: 'See who’s building in your space' })).toBeVisible()
  await expect(page.locator('.workspace-switch')).toContainText('Framebox')
})

test('cancelling discards the draft and sends nothing', async ({ page }) => {
  const state = websiteAccount({ setup: true })
  const requests: unknown[] = []
  await serve(page, state, async (route) => {
    requests.push(route.request().postDataJSON())
    return route.fulfill({ status: 500, json: { error: 'Unexpected' } })
  })
  await page.goto('/')
  let dialog = await openCreate(page)
  await dialog.getByLabel('Website', { exact: true }).fill('xpectraflow.com')
  await button(dialog, 'Cancel').click()
  await expect(dialog).toHaveCount(0)
  dialog = await openCreate(page)
  await expect(dialog.getByLabel('Website', { exact: true })).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  expect(requests).toEqual([])
})
