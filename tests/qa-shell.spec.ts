import { expect, test, type Locator, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true })
const modal = (p: Page) => p.getByRole('dialog').last()
const tabs = [
  'Overview',
  'Competitors',
  'Decision brief',
  'Customer evidence',
  'Decisions',
  'Sources',
  'Settings',
  'Pricing',
]
const start = async (page: Page, path = '/') => {
  await page.goto(path)
  await expect(page.locator('h1')).toBeVisible({ timeout: 25000 })
}
const navigate = async (page: Page, name: string) => {
  const toggle = button(page, 'Open navigation')
  if (await toggle.isVisible()) await toggle.click()
  await page.locator('button.nav-item:visible').filter({ hasText: name }).click()
  await expect(page.locator('h1')).toHaveText(name)
}
const fits = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready)
  const overflow = await page.evaluate(() =>
    Math.max(
      document.documentElement.scrollWidth - innerWidth,
      ...Array.from(document.querySelectorAll('dialog[open]'), (el) => el.scrollWidth - el.clientWidth),
    ),
  )
  expect(overflow).toBeLessThanOrEqual(1)
}

test('skip link, browser back and forward, deep link reload and stale preference fallback', async ({
  page,
  browserName,
}) => {
  await start(page)
  // macOS WebKit includes links in keyboard navigation with Option+Tab.
  await page.keyboard.press(browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab')
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('main')).toBeFocused()
  await navigate(page, 'Customer evidence')
  await navigate(page, 'Settings')
  await page.goBack()
  await expect(page.locator('h1')).toHaveText('Customer evidence')
  await page.goForward()
  await expect(page.locator('h1')).toHaveText('Settings')
  await page.evaluate(() => localStorage.setItem('helion.activeWorkspace', 'missing-workspace'))
  await page.reload()
  await expect(page.locator('h1')).toHaveText('Settings')
  expect(await page.evaluate(() => localStorage.getItem('helion.activeWorkspace'))).toBeNull()
  await start(page, '/#unrecognized')
  await expect(page.locator('h1')).toHaveText('Overview')
})

test('retry after a temporary load failure, cancel sign-out and end both tabs together', async ({
  page,
  context,
}) => {
  await page.route(
    '**/api/studio*',
    (r) => r.fulfill({ status: 503, json: { error: 'Temporarily unavailable' } }),
    { times: 1 },
  )
  await page.goto('/')
  await expect(page.locator('main').getByRole('alert')).toContainText('Temporarily unavailable')
  await button(page, 'Retry').click()
  await expect(page.locator('h1')).toHaveText('Overview', { timeout: 25000 })
  const second = await context.newPage()
  await start(second, '/#evidence')
  await button(page, 'Sign out').click()
  await button(modal(page), 'Cancel').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, 'Sign out').click()
  await button(modal(page), 'Sign out').click()
  for (const p of [page, second]) {
    await expect(p.locator('h1')).toHaveText('Studio sign in')
    await expect(p.locator('.record')).toHaveCount(0)
  }
  await expect(page).toHaveTitle(/Siftwake/)
  await expect(page.getByRole('link', { name: 'Siftwake home' })).toHaveAttribute(
    'href',
    'https://siftwake.vercel.app/',
  )
  await expect(page.getByRole('link', { name: 'Explore the sample brief' })).toHaveAttribute(
    'href',
    'https://siftwake.vercel.app/#brief',
  )
  const key = page.getByLabel('Access key')
  await button(page, 'Sign in').click()
  await expect(key).toBeFocused()
  await key.fill('invalid-example')
  await key.press('Enter')
  await expect(page.locator('main').getByRole('alert')).toContainText('valid access key')
  await button(page, 'Open local studio').click()
  await expect(page.locator('h1')).toHaveText('Overview')
  await expect(second.locator('h1')).toHaveText('Customer evidence')
})

test('workspace validation, toast dismissal and concurrent editors preserve an unsaved draft', async ({
  page,
  context,
}) => {
  await start(page)
  await button(page, 'New workspace').click()
  const d = modal(page)
  await button(d, 'Cancel').click()
  await button(page, 'New workspace').click()
  await button(d, 'Set up manually').click()
  const name = 'QA ' + randomUUID().slice(0, 8)
  await d.getByLabel('Product name').fill(name)
  await d.getByLabel('Country code').fill('!')
  await d.getByLabel('Decision question').fill('Why do people leave during export?')
  await button(d, 'Create workspace').click()
  await expect(d.getByLabel('Country code')).toBeFocused()
  await d.getByLabel('Country code').fill('in')
  await button(d, 'Create workspace').click()
  await expect(page.getByText('See who’s building in your space')).toBeVisible()
  await button(page, 'Dismiss message').click()
  await expect(page.locator('.toast')).toHaveCount(0)
  await navigate(page, 'Customer evidence')
  const second = await context.newPage()
  await start(second, '/#evidence')
  const drafts = ['The captions are difficult to find.', 'The export failed before the last frame.']
  for (const [i, p] of [page, second].entries()) {
    await expect(p.locator('.workspace-switch')).toContainText(name)
    await button(p, 'Add evidence').click()
    await modal(p).locator('[name=text]').fill(drafts[i])
    await modal(p).getByRole('checkbox').check()
  }
  await button(page, 'Save evidence').click()
  await expect(page.locator('.record')).toContainText(drafts[0])
  await button(second, 'Save evidence').click()
  await expect(modal(second).getByRole('alert')).toContainText(/copy any unsaved work/i)
  await expect(modal(second).locator('[name=text]')).toHaveValue(drafts[1])
  await second.reload()
  await expect(second.locator('.record')).toHaveCount(1)
  await expect(second.locator('.record')).toContainText(drafts[0])
})

test('responsive navigation survives resizing and every view fits at the layout boundaries', async ({
  page,
}) => {
  test.setTimeout(90000)
  await start(page)
  for (const name of tabs) {
    await navigate(page, name)
    for (const width of [320, 360, 390, 530, 667, 768, 970, 971, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: width === 667 ? 375 : 800 })
      await fits(page)
      await expect(page.locator('.workspace-switch:visible,.mobile-switch:visible')).toHaveCount(1)
    }
  }
})

test('touch navigation, on-screen input sizing and landscape editor', async ({
  browser,
  browserName,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    hasTouch: true,
    isMobile: browserName !== 'firefox',
    deviceScaleFactor: 2,
    viewport: { width: 375, height: 667 },
  })
  try {
    const page = await context.newPage()
    await start(page)
    for (const name of [...tabs.filter((name) => name !== 'Decision brief'), 'Decision brief']) {
      await button(page, 'Open navigation').tap()
      await modal(page).locator('.nav-item').filter({ hasText: name }).tap()
      await expect(page.locator('h1')).toHaveText(name)
      await fits(page)
    }
    await button(page, 'Review finding').tap()
    await button(modal(page), 'Trends').tap()
    await button(modal(page), 'Close dialog').tap()
    await page.locator('.mobile-switch').tap()
    await button(modal(page), 'New workspace').tap()
    await button(modal(page), 'Set up manually').tap()
    const field = modal(page).getByLabel('Product name')
    await field.tap()
    await field.fill('Touch demo')
    if (await page.evaluate(() => matchMedia('(pointer:coarse)').matches))
      await expect(field).toHaveCSS('font-size', '16px')
    await page.setViewportSize({ width: 667, height: 375 })
    await fits(page)
    await expect(field).toHaveValue('Touch demo')
    await button(modal(page), 'Cancel').tap()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  } finally {
    await context.close()
  }
})

test('empty workspace shortcuts, current workspace selection and first evidence save during a slow request', async ({
  page,
}) => {
  await start(page)
  await button(page, 'Studio portfolio').click()
  await button(modal(page), 'Open private workspace, VidLash').click()
  await expect(page.getByText('See who’s building in your space')).toBeVisible()
  await page.locator('.workspace-switch').click()
  await button(modal(page), 'VidLash').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await navigate(page, 'Competitors')
  await expect(page.locator('h1')).toHaveText('Competitors')
  await navigate(page, 'Decisions')
  await button(page, 'Open brief').click()
  await expect(page.locator('h1')).toHaveText('Decision brief')
  await page.locator('.workspace-switch').click()
  await button(modal(page), 'New workspace').click()
  await button(modal(page), 'Set up manually').click()
  await modal(page)
    .getByLabel('Product name')
    .fill('QA pending ' + randomUUID().slice(0, 6))
  await modal(page).getByLabel('Decision question').fill('What blocks an export?')
  await button(modal(page), 'Create workspace').click()
  await expect(modal(page)).toHaveCount(0)
  await button(page, 'Add evidence').click()
  await modal(page).locator('[name=text]').fill('The final video refused to export.')
  await modal(page).getByRole('checkbox').check()
  let release!: () => void
  const barrier = new Promise<void>((resolve) => {
    release = resolve
  })
  let writes = 0
  await page.route('**/api/studio', async (r) => {
    if (r.request().method() === 'POST') {
      writes++
      await barrier
    }
    await r.continue()
  })
  await button(modal(page), 'Save evidence').click()
  try {
    await expect.poll(() => writes).toBe(1)
    await expect(button(modal(page), 'Close dialog')).toBeDisabled()
    await expect(modal(page).locator('[name=text]')).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(modal(page)).toBeVisible()
  } finally {
    release()
  }
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await navigate(page, 'Customer evidence')
  await expect(page.locator('.record')).toHaveCount(1)
  expect(writes).toBe(1)
})

test('missing analysis, empty findings and stale coverage link back to records and sources', async ({
  page,
}) => {
  let missing = true
  await page.route('**/api/studio*', async (r) => {
    const response = await r.fetch()
    const data = await response.json()
    const w = data.workspace
    if (missing) {
      delete w.analysis
      w.analysisError = 'Analysis unavailable in this fixture'
    } else w.analysis.findings = []
    w.sources[0].enabled = true
    w.sources[0].provider = 'licensed'
    delete w.sources[0].lastSuccess
    await r.fulfill({ response, json: data })
  })
  await start(page, '/#report')
  await expect(page.getByText('No current brief')).toBeVisible()
  await button(page, 'Review sources').click()
  await expect(page.locator('h1')).toHaveText('Sources')
  await navigate(page, 'Decision brief')
  await button(page, 'View evidence').click()
  await expect(page.locator('h1')).toHaveText('Customer evidence')
  missing = false
  await start(page, '/#report')
  // A fragment-only navigation keeps the current snapshot; reload the changed fixture.
  await page.reload()
  await expect(page.getByText('Gather more evidence')).toBeVisible()
  await button(page, 'View evidence').click()
  await expect(page.locator('.inbox .record').first()).toBeVisible()
})

test('malformed responses and rejected uploads show a recoverable error with the draft intact', async ({
  page,
}) => {
  await start(page, '/#evidence')
  await button(page, 'Add evidence').click()
  const d = modal(page)
  const field = d.locator('[name=text]')
  const draft = 'The correction cost changed after checkout.'
  await field.fill(draft)
  for (const [status, pattern] of [
    [413, /too large/i],
    [502, /could not read/i],
  ] as const) {
    await page.route(
      '**/api/studio',
      (r) => r.fulfill({ status, contentType: 'text/html', body: '<p>synthetic error</p>' }),
      { times: 1 },
    )
    await button(d, 'Save evidence').click()
    await expect(d.getByRole('alert')).toContainText(pattern)
    await expect(field).toHaveValue(draft)
  }
  await button(d, 'Cancel').click()
  await expect(page.getByText(draft)).toHaveCount(0)
})

test('navigation finishes moving focus before the first control can receive keyboard input', async ({
  page,
}) => {
  await start(page)
  const main = page.getByRole('main')
  // Simulate reaching a control as soon as React inserts it, before the next
  // paint. A delayed focus reset used to interrupt the next keystroke.
  await main.evaluate((node) => {
    const observer = new MutationObserver(() => {
      const input = node.querySelector<HTMLInputElement>('input[type="search"]')
      if (!input) return
      observer.disconnect()
      input.focus()
    })
    observer.observe(node, { childList: true, subtree: true })
  })
  await navigate(page, 'Customer evidence')
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )
  const search = page.getByRole('searchbox')
  await expect(search).toBeFocused()
  await page.keyboard.type('export')
  await expect(search).toHaveValue('export')
})
