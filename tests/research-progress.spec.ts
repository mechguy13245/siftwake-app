import { expect, test, type Page, type Route } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { blank, date } from '../lib/server/example'
import type { Snapshot } from '../lib/types'
import type { Discovery } from '../lib/discovery/types'

const checkedAt = '2026-12-19T08:30:00.000Z'
const longDomain =
  'a-product-with-an-unusually-long-but-valid-website-name.research-workspace-with-another-long-subdomain.example.com'

function deferred() {
  let release!: () => void
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

function account(): Snapshot {
  const workspace = blank('loader-original', {
    name: 'Loader fixture',
    country: 'US',
    question: 'What blocks onboarding?',
    due: date(7),
    options: '',
    competitors: [],
  })
  return {
    user: { name: 'Fixture owner', role: 'owner', local: false },
    workspace,
    workspaces: [{ id: workspace.id, name: workspace.product.name, demo: false }],
  }
}

// Authored interaction fixtures only; no provider or live website is contacted.
function research(url = 'https://example.com/', name = 'Loader fixture'): Discovery {
  return {
    url,
    status: 'ready',
    profile: {
      name,
      url,
      category: 'Test software',
      audience: 'Test teams',
      summary: 'An authored UI fixture.',
    },
    competitors: [],
    observations: [],
    changes: [],
    coverage: [
      {
        id: 'websites',
        label: 'Product websites',
        status: 'active',
        detail: 'A fixture website was checked.',
      },
      { id: 'search', label: 'Web search', status: 'active', detail: 'Authored fixture results.' },
      {
        id: 'reddit',
        label: 'Reddit feedback',
        status: 'not-connected',
        detail: 'No Reddit feedback collected.',
      },
      { id: 'meta', label: 'Meta ads', status: 'not-connected', detail: 'No Meta ads collected.' },
    ],
    monitoring: true,
    lastChecked: checkedAt,
    lastDiscovered: checkedAt,
    nextCheck: '2026-12-20T08:30:00.000Z',
  }
}

async function serve(page: Page, state: Snapshot, post: (route: Route) => Promise<unknown>) {
  await page.route('**/api/studio*', (route) =>
    route.request().method() === 'GET' ? route.fulfill({ json: state }) : post(route),
  )
}

async function pauseClock(page: Page) {
  await page.clock.install({ time: new Date('2026-12-19T10:00:00.000Z') })
  await page.clock.pauseAt(new Date('2026-12-19T10:00:01.000Z'))
}

test('creation progress rotates at five seconds, preserves a failed draft and resets on a successful retry at 320px', async ({
  page,
}) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 320, height: 740 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const state = account()
  const failure = deferred(),
    success = deferred()
  const requests: Record<string, unknown>[] = []
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await serve(page, state, async (route) => {
    requests.push(route.request().postDataJSON())
    if (requests.length === 1) {
      await failure.promise
      return route.fulfill({
        status: 502,
        json: { error: 'The fixture website did not respond. Please retry.' },
      })
    }
    await success.promise
    state.workspace = {
      ...state.workspace,
      id: 'loader-created',
      product: {
        ...state.workspace.product,
        name: 'Patient workspace',
        country: 'IN',
        question: 'Which onboarding step needs work?',
      },
      discovery: research('https://' + longDomain + '/', 'Patient workspace'),
    }
    state.workspaces.push({ id: state.workspace.id, name: state.workspace.product.name, demo: false })
    return route.fulfill({ json: { data: state } })
  })
  await page.goto('/')
  await expect(page.locator('h1')).toHaveText('Overview')
  await pauseClock(page)
  await page.locator('.mobile-switch').click()
  await page.getByRole('dialog').getByRole('button', { name: 'New workspace', exact: true }).click()
  const modal = page.getByRole('dialog', { name: 'New workspace', exact: true })
  const website = modal.locator('input[name="website"]')
  const name = modal.locator('input[name="name"]')
  const country = modal.locator('input[name="country"]')
  const question = modal.locator('textarea[name="question"]')
  const details = modal.getByRole('button', { name: 'Add customer research details (optional)', exact: true })
  await website.fill(longDomain)
  // Website research names the product from the site, so website mode never asks for a name.
  await expect(name).toBeHidden()
  await expect(details).toHaveAttribute('aria-expanded', 'false')
  await details.click()
  await expect(details).toHaveAttribute('aria-expanded', 'true')
  await country.fill('India')
  await question.fill('Which onboarding step needs work?')
  await modal.getByRole('button', { name: 'Create workspace', exact: true }).click()
  const progress = modal.getByRole('region', { name: 'Website research in progress', exact: true })
  const status = progress.getByRole('status')
  const timer = progress.getByTestId('research-elapsed')
  try {
    await expect(progress).toBeVisible()
    // The form, including the submit button, hides; focus moves to the progress instead of the page.
    await expect(progress).toBeFocused()
    await expect(status).toContainText('Understanding your product')
    await expect(timer).toHaveText('0:00 elapsed')
    await expect(modal.locator('fieldset')).toHaveAttribute('hidden')
    await expect(website).toHaveCount(1)
    await expect(website).toBeHidden()
    await expect(modal.getByRole('button', { name: 'Close dialog' })).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(modal).toBeVisible()
    await page.keyboard.press('Enter')
    const focus = await page.evaluate(() => [document.activeElement?.tagName, document.activeElement?.id])
    await page.clock.runFor(4999)
    await expect(status).toContainText('Understanding your product')
    await expect(timer).toHaveText('0:04 elapsed')
    await expect(timer).toHaveAttribute('aria-hidden', 'true')
    await expect(status).not.toContainText('elapsed')
    await page.clock.runFor(1)
    await expect(status).toContainText('Finding relevant competitors')
    await expect(timer).toHaveText('0:05 elapsed')
    expect(await page.evaluate(() => [document.activeElement?.tagName, document.activeElement?.id])).toEqual(
      focus,
    )
    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({
      action: 'discoverCreate',
      url: longDomain,
      name: '',
      country: 'IN',
      question: 'Which onboarding step needs work?',
    })
    await expect(progress).not.toContainText(/Reddit|Meta ads|reading reviews/i)
    expect(
      await progress.evaluate(
        (element) =>
          element.getAnimations({ subtree: true }).filter((animation) => animation.playState === 'running')
            .length,
      ),
    ).toBe(0)
    expect(
      await page.evaluate(() =>
        Math.max(
          document.documentElement.scrollWidth - innerWidth,
          ...Array.from(
            document.querySelectorAll('dialog[open]'),
            (dialog) => dialog.scrollWidth - dialog.clientWidth,
          ),
        ),
      ),
    ).toBeLessThanOrEqual(1)
    await page.clock.resume()
    expect(
      (
        await new AxeBuilder({ page })
          .include('dialog[open]')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
      ).violations,
    ).toEqual([])
    await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000))
    failure.release()
    await expect(progress).toHaveCount(0)
    await expect(modal.getByRole('alert')).toContainText('Please retry')
    await expect(website).toBeVisible()
    await expect(website).toHaveValue(longDomain)
    await expect(details).toHaveAttribute('aria-expanded', 'true')
    await expect(country).toHaveValue('India')
    await expect(question).toHaveValue('Which onboarding step needs work?')
    await modal.getByRole('button', { name: 'Create workspace', exact: true }).click()
    await expect(progress).toBeVisible()
    await expect(progress).toBeFocused()
    await expect(status).toContainText('Understanding your product')
    await expect(timer).toHaveText('0:00 elapsed')
    expect(requests).toHaveLength(2)
    expect(requests[1]).toEqual(requests[0])
    success.release()
    await expect(modal).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Patient workspace', exact: true })).toBeVisible()
    await expect(page).toHaveURL(/#brief\?workspace=loader-created$/)
    expect(await page.evaluate(() => localStorage.getItem('helion.activeWorkspace'))).toBe('loader-created')
    await page.clock.runFor(10000)
    await expect(page.getByRole('region', { name: 'Website research in progress', exact: true })).toHaveCount(
      0,
    )
    expect(requests).toHaveLength(2)
    expect(errors).toEqual([])
  } finally {
    failure.release()
    success.release()
  }
})

test('monitoring has distinct progress copy and hides stale failure warnings during both check and research retries', async ({
  page,
}) => {
  const state = account()
  state.workspace.discovery = {
    ...research(),
    status: 'failed',
    error: 'The previous fixture check timed out.',
  }
  const check = deferred(),
    rediscover = deferred()
  const requests: Record<string, unknown>[] = []
  await serve(page, state, async (route) => {
    const request = route.request().postDataJSON()
    requests.push(request)
    if (request.action === 'discoveryRefresh') {
      await check.promise
      return route.fulfill({ status: 502, json: { error: 'Fixture check failed again. Retry research.' } })
    }
    await rediscover.promise
    state.workspace.discovery = research()
    state.workspace.revision++
    return route.fulfill({ json: { data: state } })
  })
  await page.goto('/')
  const oldWarning = page.getByText('Website checks could not complete', { exact: true })
  await expect(oldWarning).toBeVisible()
  await pauseClock(page)
  await page.getByRole('button', { name: 'Check for changes', exact: true }).click()
  const progress = page.getByRole('region', { name: 'Website check in progress', exact: true })
  try {
    await expect(progress).toBeVisible()
    await expect(progress.getByRole('status')).toContainText('Revisiting monitored websites')
    await expect(progress).not.toContainText(/search|Reddit|Meta|reviews|ads/i)
    await expect(oldWarning).toHaveCount(0)
    await page.clock.runFor(5000)
    await expect(progress.getByRole('status')).toContainText('Comparing with your baseline')
    expect(requests.map((request) => request.action)).toEqual(['discoveryRefresh'])
    check.release()
    await expect(progress).toHaveCount(0)
    await expect(oldWarning).toBeVisible()
    await page.getByText('Research settings', { exact: true }).click()
    await page.getByRole('button', { name: 'Find competitors again', exact: true }).click()
    const researchProgress = page.getByRole('region', { name: 'Website research in progress', exact: true })
    await expect(researchProgress.getByRole('status')).toContainText('Understanding your product')
    await expect(researchProgress.getByTestId('research-elapsed')).toHaveText('0:00 elapsed')
    await expect(oldWarning).toHaveCount(0)
    await page.clock.runFor(5000)
    await expect(researchProgress.getByRole('status')).toContainText('Finding relevant competitors')
    expect(requests.map((request) => request.action)).toEqual(['discoveryRefresh', 'discover'])
    rediscover.release()
    await expect(researchProgress).toHaveCount(0)
    await expect(oldWarning).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Check for changes', exact: true })).toBeEnabled()
  } finally {
    check.release()
    rediscover.release()
  }
})
