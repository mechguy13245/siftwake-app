import { expect, test, type Page, type Route } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { blank, date } from '../lib/server/example'
import type { Snapshot } from '../lib/types'
import type { Discovery } from '../lib/discovery/types'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const checkedAt = '2026-12-19T08:30:00.000Z'
const nextCheck = '2026-12-20T08:30:00.000Z'

function account(setup = false): Snapshot {
  const workspace = blank('website-ui-test', {
    name: setup ? 'My research' : 'Xpectra',
    question: setup ? '' : 'xpectraflow.com',
    country: setup ? '' : 'US',
    due: date(7),
    options: '',
    competitors: [],
  })
  if (setup) workspace.setupRequired = true
  return {
    user: { name: 'Website researcher', role: 'owner', local: false },
    workspace,
    workspaces: [{ id: workspace.id, name: workspace.product.name, demo: false }],
  }
}

// Authored UI fixtures. These are not live research or claims about any product.
function research(): Discovery {
  return {
    url: 'https://xpectraflow.com/',
    status: 'partial',
    profile: {
      name: 'Xpectra',
      url: 'https://xpectraflow.com/',
      summary: 'A test fixture for hardware-test data research.',
      category: 'Sensor data infrastructure',
      audience: 'Hardware engineering teams',
    },
    competitors: [
      {
        name: 'Signal Archive',
        url: 'https://example.org/',
        reason: 'This fixture represents a related sensor-data product.',
        relationship: 'direct',
        citations: [{ url: 'https://example.org/product', title: 'Signal Archive product page' }],
        domainVerification: { status: 'unverified' },
        checkedAt,
      },
    ],
    observations: [
      {
        id: 'observation-1',
        product: 'Signal Archive',
        kind: 'pricing',
        title: 'Pricing requires a sales conversation',
        detail: 'The checked fixture page says to contact sales.',
        url: 'https://example.org/pricing',
        observedAt: checkedAt,
      },
    ],
    changes: [],
    coverage: [
      { id: 'websites', label: 'Product websites', status: 'active', detail: 'Two public pages checked.' },
      {
        id: 'search',
        label: 'Web search',
        status: 'active',
        detail: 'Search supplied cited competitor suggestions.',
      },
      {
        id: 'reddit',
        label: 'Reddit feedback',
        status: 'not-connected',
        detail: 'No Reddit feedback has been collected.',
      },
      {
        id: 'meta',
        label: 'Meta ads',
        status: 'not-connected',
        detail: 'No Meta ads have been collected.',
        links: [{ label: 'Open Meta Ad Library', url: 'https://www.facebook.com/ads/library/' }],
      },
    ],
    monitoring: true,
    lastChecked: checkedAt,
    nextCheck,
  }
}

async function serve(page: Page, state: Snapshot, post: (route: Route) => Promise<unknown>) {
  // The fixtures are dated around checkedAt; a later run date must not turn the next check into "Due now".
  await page.clock.setFixedTime('2026-12-19T10:00:00.000Z')
  await page.route('**/api/studio*', (route) =>
    route.request().method() === 'GET' ? route.fulfill({ json: state }) : post(route),
  )
}

test('a domain starts website research with a real waiting state and cited, dated results', async ({
  page,
}) => {
  const state = account()
  const requests: Record<string, unknown>[] = []
  let release!: () => void
  const barrier = new Promise<void>((resolve) => {
    release = resolve
  })
  await serve(page, state, async (route) => {
    requests.push(route.request().postDataJSON())
    await barrier
    state.workspace.discovery = research()
    state.workspace.revision++
    await route.fulfill({ json: { data: state } })
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'See who’s building in your space' })).toBeVisible()
  await expect(page.getByLabel('Your website')).toHaveValue('xpectraflow.com')
  await button(page, 'Research competitors').click()
  await expect(page.getByRole('status')).toContainText('Understanding your product')
  await expect(button(page, 'Researching…')).toBeDisabled()
  expect(requests).toEqual([
    { action: 'discover', workspace: state.workspace.id, revision: 1, url: 'xpectraflow.com' },
  ])
  release()
  await expect(page.getByRole('heading', { name: 'Xpectra', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Signal Archive', exact: true })).toHaveAttribute(
    'href',
    'https://example.org/',
  )
  await page.getByText('Research details', { exact: true }).click()
  await expect(page.getByRole('link', { name: 'Signal Archive product page' })).toHaveAttribute(
    'href',
    'https://example.org/product',
  )
  await expect(
    page.getByText('Suggested website; no unambiguous company-directory match was found.'),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Pricing requires a sales conversation' })).toBeVisible()
  await expect(page.getByText('No changes recorded yet.', { exact: false })).toBeVisible()
  await page
    .getByRole('group', { name: 'Landscape views' })
    .getByRole('button', { name: 'Coverage', exact: true })
    .click()
  for (const name of ['Reddit feedback', 'Meta ads']) {
    const card = page.locator('article').filter({ has: page.getByRole('heading', { name, exact: true }) })
    await expect(card).toContainText('Not connected')
    await expect(card).toContainText(
      name === 'Meta ads' ? 'No Meta ads have been collected' : 'No Reddit feedback has been collected',
    )
  }
  await expect(page.getByText('Last checked', { exact: true }).locator('..')).toContainText('Dec 19, 2026')
  await expect(page.getByText('Next check', { exact: true }).locator('..')).toContainText('Dec 20, 2026')
  await expect(button(page, 'Add evidence')).toBeVisible()
})

test('a failed scan keeps the domain and allows a useful retry', async ({ page }) => {
  const state = account()
  let calls = 0
  await serve(page, state, async (route) => {
    if (++calls === 1)
      return route.fulfill({
        status: 502,
        json: { error: 'Website could not be read. Check the address and retry.' },
      })
    state.workspace.discovery = research()
    return route.fulfill({ json: { data: state } })
  })
  await page.goto('/')
  await page.getByLabel('Your website').fill('https://xpectraflow.com/')
  await button(page, 'Research competitors').click()
  await expect(page.locator('main').getByRole('alert')).toContainText('Check the address and retry')
  await expect(page.getByLabel('Your website')).toHaveValue('https://xpectraflow.com/')
  await expect(button(page, 'Research competitors')).toBeEnabled()
  await button(page, 'Research competitors').click()
  await expect(page.getByRole('heading', { name: 'Xpectra', exact: true })).toBeVisible()
  await expect(page.locator('main').getByRole('alert')).toHaveCount(0)
  expect(calls).toBe(2)
})

test('saved failures expose safe owner diagnostics and indexed results show their official sources', async ({
  page,
}) => {
  const state = account()
  state.workspace.discovery = {
    ...research(),
    status: 'failed',
    monitoring: false,
    competitors: [],
    observations: [],
    error: 'We could not verify what this website offers from public product sources.',
  }
  state.diagnostics = {
    mastra: true,
    gateway: false,
    supabase: false,
    scheduler: 'off',
    history: 'workspace',
    runs: [],
    discoveryRuns: [
      {
        traceId: 'a'.repeat(32),
        operation: 'discovery',
        startedAt: checkedAt,
        finishedAt: checkedAt,
        durationMs: 12000,
        status: 'failed',
        failureCode: 'target_unverified',
        failureStage: 'report_validation',
        exportState: 'flushed',
        droppedStages: 0,
        stages: [],
      },
    ],
  }
  await serve(page, state, async (route) => {
    state.workspace.discovery = {
      ...research(),
      targetSource: 'indexed',
      lastDiscovered: checkedAt,
      profile: {
        ...research().profile,
        citations: [{ url: 'https://xpectraflow.com/product', title: 'Official Xpectra product source' }],
      },
    }
    return route.fulfill({ json: { data: state } })
  })
  await page.goto('/')
  await page
    .getByRole('group', { name: 'Landscape views' })
    .getByRole('button', { name: 'Coverage', exact: true })
    .click()
  await page.getByText('Research diagnostics', { exact: true }).click()
  // Plain language first; the raw code and trace ID stay under "Technical details".
  await expect(page.getByText('Checking research results', { exact: true })).toBeVisible()
  await expect(
    page.getByText('Your product could not be verified from public sources', { exact: true }),
  ).toBeVisible()
  const trace = page.getByText('a'.repeat(32), { exact: true })
  await expect(trace).toBeHidden()
  await page.getByText('Technical details', { exact: true }).click()
  await expect(trace).toBeVisible()
  await expect(page.getByText('target_unverified', { exact: true })).toBeVisible()
  await expect(page.getByText('Sent to Mastra. Use the trace ID there to confirm receipt.')).toBeVisible()
  await expect(button(page, 'Check for changes')).toBeDisabled()
  await expect(button(page, 'Resume monitoring')).toBeDisabled()
  await button(page, 'Find competitors again').click()
  await page.getByText('About this product', { exact: true }).click()
  await expect(page.getByText('Identified from indexed official sources.', { exact: false })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Official Xpectra product source' })).toHaveAttribute(
    'href',
    'https://xpectraflow.com/product',
  )
  state.user.role = 'analyst'
  delete state.diagnostics
  await page.reload()
  await page
    .getByRole('group', { name: 'Landscape views' })
    .getByRole('button', { name: 'Coverage', exact: true })
    .click()
  await expect(page.getByText('Research diagnostics', { exact: true })).toHaveCount(0)
})

test('switching workspaces clears the previous website draft and scan error', async ({ page }) => {
  const state = account()
  state.workspace.discovery = research()
  const researched = state.workspace
  const fresh = blank('fresh-website-ui-test', {
    ...researched.product,
    name: 'Fresh project',
    question: 'What should we research next?',
  })
  state.workspaces.push({ id: fresh.id, name: fresh.product.name, demo: false })
  await serve(page, state, async (route) => {
    const request = route.request().postDataJSON()
    if (request.action === 'discover')
      return route.fulfill({
        status: 503,
        json: { error: 'This website could not be checked. Retry later.' },
      })
    expect(request.action).toBe('select')
    state.workspace = request.id === fresh.id ? fresh : researched
    return route.fulfill({ json: { data: state } })
  })
  await page.goto('/')
  await page.getByText('Research settings', { exact: true }).click()
  await expect(page.getByLabel('Your website')).toHaveValue('https://xpectraflow.com/')
  await page.getByLabel('Your website').fill('https://edited.example.org/')
  await button(page, 'Find competitors again').click()
  await expect(page.locator('main').getByRole('alert')).toContainText('This website could not be checked')
  await expect(page.getByLabel('Your website')).toHaveValue('https://edited.example.org/')

  await page.locator('.workspace-switch').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Fresh project', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'See who’s building in your space' })).toBeVisible()
  await expect(page.getByLabel('Your website')).toHaveValue('')
  await expect(button(page, 'Research competitors')).toBeDisabled()
  await expect(page.locator('main').getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Xpectra', exact: true })).toHaveCount(0)

  await page.locator('.workspace-switch').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Xpectra', exact: true }).click()
  await page.getByText('Research settings', { exact: true }).click()
  await expect(page.getByLabel('Your website')).toHaveValue('https://xpectraflow.com/')
  await expect(page.locator('main').getByRole('alert')).toHaveCount(0)
})

test('monitor controls persist pause and resume, and checks display actual changes', async ({ page }) => {
  const state = account()
  state.workspace.discovery = research()
  const requests: Record<string, unknown>[] = []
  await serve(page, state, async (route) => {
    const request = route.request().postDataJSON()
    requests.push(request)
    if (request.action === 'discoveryMonitor') {
      state.workspace.discovery!.monitoring = request.enabled
      state.workspace.discovery!.nextCheck = request.enabled ? nextCheck : undefined
    } else {
      state.workspace.discovery!.changes = [
        {
          id: 'change-1',
          product: 'Signal Archive',
          title: 'New comparison feature',
          before: 'Review one test at a time.',
          after: 'Compare several test runs.',
          url: 'https://example.org/product',
          detectedAt: checkedAt,
        },
      ]
    }
    state.workspace.revision++
    await route.fulfill({ json: { data: state } })
  })
  await page.goto('/')
  await button(page, 'Pause monitoring').click()
  await expect(button(page, 'Resume monitoring')).toBeVisible()
  await expect(page.getByText('Monitoring paused', { exact: true })).toBeVisible()
  await expect(page.getByText('Next check', { exact: true }).locator('..')).toHaveText('Next check Paused')
  await button(page, 'Resume monitoring').click()
  await expect(button(page, 'Pause monitoring')).toBeVisible()
  await button(page, 'Check for changes').click()
  await expect(page.getByRole('heading', { name: 'New comparison feature' })).toBeVisible()
  await page.getByText('Compare change', { exact: true }).click()
  await expect(page.getByText('Review one test at a time.', { exact: true })).toBeVisible()
  await expect(page.getByText('Compare several test runs.', { exact: true })).toBeVisible()
  expect(requests.map(({ action, enabled, revision }) => ({ action, enabled, revision }))).toEqual([
    { action: 'discoveryMonitor', enabled: false, revision: 1 },
    { action: 'discoveryMonitor', enabled: true, revision: 2 },
    { action: 'discoveryRefresh', enabled: undefined, revision: 3 },
  ])
})

test('new accounts can research before selecting a country and still finish manual setup later', async ({
  page,
}) => {
  const state = account(true)
  let request: Record<string, unknown> | undefined
  await serve(page, state, async (route) => {
    request = route.request().postDataJSON()
    state.workspace.discovery = research()
    state.workspace.revision++
    await route.fulfill({ json: { data: state } })
  })
  await page.goto('/')
  // Website research comes first. Customer research setup is optional and lives in Customer evidence.
  await expect(page.locator('h1')).toHaveText('Overview')
  await expect(page.getByRole('heading', { name: 'See who’s building in your space' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Go deeper with customer research' })).toBeVisible()
  await page.getByLabel('Your website').fill('xpectraflow.com')
  await button(page, 'Research competitors').click()
  await expect(page.getByRole('heading', { name: 'Xpectra', exact: true })).toBeVisible()
  expect(request).toMatchObject({ action: 'discover', url: 'xpectraflow.com' })
  expect(request).not.toHaveProperty('country')
  expect(state.workspace.product.country).toBe('')
  await page.reload()
  await expect(page.locator('h1')).toHaveText('Overview')
  await page.locator('button.nav-item').filter({ hasText: 'Sources' }).click()
  await expect(page.getByRole('heading', { name: 'Website monitoring', exact: true })).toBeVisible()
  await expect(button(page, 'Add source')).toHaveCount(0)
  await button(page, 'Set up customer research').click()
  await expect(page.locator('h1')).toHaveText('Customer evidence')
  await expect(page).toHaveURL(/#evidence\?workspace=website-ui-test$/)
  await expect(page.getByLabel('Market code')).toBeFocused()
  await page.locator('button.nav-item').filter({ hasText: 'Overview' }).click()
  await page.locator('button.nav-item').filter({ hasText: 'Customer evidence' }).click()
  await expect(page.locator('h1')).toHaveText('Customer evidence')
  await expect(page.getByRole('heading', { name: 'Set up customer research', exact: true })).toBeVisible()
  await expect(page.getByLabel('Market code')).toBeVisible()
  await expect(page.getByLabel('Market code')).toHaveValue('')
})

test('a URL-only new workspace uses one atomic create-and-research request and selects its result', async ({
  page,
}) => {
  const state = account()
  const requests: Record<string, unknown>[] = []
  await serve(page, state, async (route) => {
    requests.push(route.request().postDataJSON())
    state.workspace = {
      ...state.workspace,
      id: 'created-website-workspace',
      setupRequired: true,
      discovery: research(),
      product: { ...state.workspace.product, country: '' },
    }
    state.workspaces.push({ id: state.workspace.id, name: state.workspace.product.name, demo: false })
    await route.fulfill({ json: { data: state } })
  })
  await page.goto('/')
  await page.locator('.workspace-switch').click()
  await page.getByRole('dialog').getByRole('button', { name: 'New workspace', exact: true }).click()
  const modal = page.getByRole('dialog')
  await modal.getByLabel('Website', { exact: true }).fill('xpectraflow.com')
  await expect(modal.getByLabel('Country code')).toHaveValue('')
  await modal.getByRole('button', { name: 'Create workspace', exact: true }).click()
  await expect(modal).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Xpectra', exact: true })).toBeVisible()
  expect(requests).toEqual([
    {
      action: 'discoverCreate',
      workspace: 'website-ui-test',
      revision: 1,
      url: 'xpectraflow.com',
      name: '',
      country: '',
      question: '',
    },
  ])
  expect(await page.evaluate(() => localStorage.getItem('helion.activeWorkspace'))).toBe(
    'created-website-workspace',
  )
  await expect(page).toHaveURL(/#brief\?workspace=created-website-workspace$/)
})

test('research is readable on mobile and desktop, and only owners can run checks', async ({ page }) => {
  const state = account()
  state.workspace.discovery = research()
  await serve(page, state, (route) => route.fulfill({ status: 500 }))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Xpectra', exact: true })).toBeVisible()
  for (const width of [320, 390, 768, 1420]) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate(() => document.fonts.ready)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
      1,
    )
  }
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  for (const role of ['reviewer', 'analyst'] as const) {
    state.user.role = role
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Xpectra', exact: true })).toBeVisible()
    await expect(page.getByLabel('Your website')).toHaveCount(0)
    await expect(button(page, 'Check for changes')).toHaveCount(0)
    await expect(button(page, 'Pause monitoring')).toHaveCount(0)
    if (role === 'reviewer') await expect(button(page, 'Add evidence')).toHaveCount(0)
  }
})
