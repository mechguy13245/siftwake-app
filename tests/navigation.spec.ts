import { expect, test, type Locator, type Page } from '@playwright/test'
import { recordWrites, serve, websiteAccount, workspaceId } from './website-fixtures'

const button = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true })
const pages = [
  ['Overview', 'brief'],
  ['Competitors', 'watchlist'],
  ['Decision brief', 'report'],
  ['Customer evidence', 'evidence'],
  ['Decisions', 'decisions'],
  ['Sources', 'sources'],
  ['Settings', 'settings'],
  ['Pricing', 'pricing'],
] as const
const rail = [
  ['Competitor intelligence', ['Overview', 'Competitors']],
  ['Customer research', ['Decision brief', 'Customer evidence', 'Decisions']],
  ['Workspace', ['Sources', 'Settings', 'Pricing', 'Studio portfolio']],
]

/** Group labels and item labels in rail order. Counts and icons are left out. */
function groups(nav: Locator) {
  return nav.evaluate((element) => {
    const found: [string, string[]][] = []
    for (const child of element.children) {
      if (child.matches('.eyebrow')) found.push([child.textContent!.trim(), []])
      else if (child.matches('button'))
        found.at(-1)![1].push(
          Array.from(child.childNodes, (node) => (node.nodeType === Node.TEXT_NODE ? node.textContent : ''))
            .join('')
            .trim(),
        )
    }
    return found
  })
}

/** Headings in the main content that skip a level, e.g. an h3 straight after the h1. */
function skippedHeadings(page: Page) {
  return page.locator('main').evaluate((main) => {
    const headings = Array.from(main.querySelectorAll('h1, h2, h3, h4, h5, h6')).filter((h) =>
      h.checkVisibility(),
    )
    return headings.flatMap((heading, i) => {
      const level = Number(heading.tagName[1]),
        previous = i ? Number(headings[i - 1].tagName[1]) : 0
      return level > previous + 1 ? [heading.tagName + ' "' + heading.textContent!.trim() + '"'] : []
    })
  })
}

test('the rail groups pages by job, and every page has one h1 named after its rail item', async ({
  page,
}) => {
  const writes = recordWrites(page)
  const state = websiteAccount()
  // A connected feed that failed its last sync flags Sources.
  state.workspace.sources.push({
    ...state.workspace.sources[0],
    id: 'licensed-feed',
    name: 'Licensed reviews',
    provider: 'licensed',
    configKey: 'LICENSED_FEED',
    lastError: 'The feed did not respond.',
  })
  await serve(page, state)
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: 'Studio' })
  expect(await groups(nav)).toEqual(rail)
  // A hidden comma keeps screen readers from running the label and its count together.
  const item = (label: string) => nav.locator('button.nav-item').filter({ hasText: label })
  await expect(item('Competitors')).toHaveAccessibleName('Competitors , 3')
  await expect(item('Sources')).toHaveAccessibleName('Sources , Coverage issue')
  await expect(item('Customer evidence')).toHaveAccessibleName('Customer evidence')
  for (const [label, route] of pages) {
    await item(label).click()
    await expect(page.locator('h1')).toHaveCount(1)
    await expect(page.locator('h1')).toHaveText(label)
    await expect(page).toHaveURL(new RegExp('#' + route + '\\?workspace=' + workspaceId + '$'))
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(1)
    await expect(item(label)).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('main')).toBeFocused()
    expect(await skippedHeadings(page), label).toEqual([])
  }
  // The portfolio is a dialog over the current page, not a page of its own.
  await button(nav, 'Studio portfolio').click()
  await expect(page.getByRole('dialog', { name: 'Studio portfolio', exact: true })).toBeVisible()
  await expect(page.locator('h1')).toHaveText('Pricing')
  expect(writes).toEqual([])
})

test('the phone navigation sheet keeps the same groups and closes on selection', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await serve(page, websiteAccount())
  await page.goto('/')
  const toggle = button(page, 'Open navigation')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await toggle.click()
  const sheet = page.getByRole('dialog', { name: 'Navigation', exact: true })
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  expect(await groups(sheet.getByRole('navigation', { name: 'Studio' }))).toEqual(rail)
  await sheet.locator('button.nav-item').filter({ hasText: 'Competitors' }).click()
  await expect(sheet).toHaveCount(0)
  await expect(page.locator('h1')).toHaveText('Competitors')
  await expect(page.locator('.mobile-switch')).toHaveAccessibleName('Switch workspace, Xpectra')
})

test('deep links restore the page and the workspace after a reload', async ({ page }) => {
  // The local studio seeds its sample workspaces on the first plain visit.
  await page.goto('/')
  await expect(page.locator('h1')).toHaveText('Overview', { timeout: 25000 })
  await page.goto('about:blank')
  await page.goto('/#evidence?workspace=demo-gateleaf')
  await expect(page.locator('h1')).toHaveText('Customer evidence', { timeout: 25000 })
  const workspace = page.locator('.workspace-switch')
  await expect(workspace).toContainText('Gateleaf')
  await page.reload()
  await expect(page.locator('h1')).toHaveText('Customer evidence')
  await expect(workspace).toContainText('Gateleaf')
  await page.locator('button.nav-item').filter({ hasText: 'Competitors' }).click()
  await expect(page).toHaveURL(/#watchlist\?workspace=demo-gateleaf$/)
  await page.reload()
  await expect(page.locator('h1')).toHaveText('Competitors')
  await expect(workspace).toContainText('Gateleaf')
  await page.goBack()
  await expect(page.locator('h1')).toHaveText('Customer evidence')
  await expect(workspace).toContainText('Gateleaf')
  // A link to another workspace opens that workspace on the linked page.
  await page.goto('/#sources?workspace=demo-vidlash')
  await expect(page.locator('h1')).toHaveText('Sources')
  await expect(workspace).toContainText('VidLash')
  await expect(page).toHaveURL(/#sources\?workspace=demo-vidlash$/)
})

test('the first load shows a busy skeleton with a spoken status and no heading until data arrives', async ({
  page,
}) => {
  let release!: () => void
  const arrived = new Promise<void>((resolve) => (release = resolve))
  const state = websiteAccount()
  await page.route('**/api/studio*', async (route) => {
    await arrived
    await route.fulfill({ json: state })
  })
  await page.goto('/')
  const skeleton = page.locator('[aria-busy="true"]')
  await expect(skeleton).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Loading workspace')
  await expect(page.locator('h1')).toHaveCount(0)
  await expect(page.getByText('Opening research workspace')).toHaveCount(0)
  release()
  await expect(page.locator('h1')).toHaveText('Overview')
  await expect(skeleton).toHaveCount(0)
})
