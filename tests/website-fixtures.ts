import type { Page, Route } from '@playwright/test'
import { blank, date } from '../lib/server/example'
import type { Evidence, Overview, Role, Snapshot, Workspace } from '../lib/types'
import type { Discovery } from '../lib/discovery/types'
import type { DiscoveryDiagnostics } from '../lib/mastra/discovery'

// Authored UI fixtures for website research. They are not live research or claims about any
// product, and every page and request stays inside the test browser.

export const workspaceId = 'website-fixture'
/** The fixtures' present moment. `serve` pins the browser clock here, so "Due now" and dates are stable. */
export const fixtureNow = '2026-12-19T10:00:00.000Z'
export const checkedAt = '2026-12-19T08:30:00.000Z'
export const nextCheck = '2026-12-20T08:30:00.000Z'
export const baselineAt = '2026-12-12T08:30:00.000Z'

/** Longer than the 155-character excerpt limit, so any truncation would show. */
export const reasons = {
  'Bench Ledger':
    'Bench Ledger keeps a shared log of lab bench sessions, instruments and calibration notes. It overlaps with Xpectra when teams want one place to review what happened during a hardware test, but it does not capture raw sensor streams.',
  'Signal Archive':
    'Signal Archive stores sensor recordings from test rigs and lets hardware teams compare runs across firmware versions. Its product page describes the same capture, storage and comparison workflow that Xpectra offers to engineering teams.',
  'Trace Harbor':
    'Trace Harbor collects telemetry from validation rigs and flags runs that drift from an approved baseline. Its documentation targets the same hardware validation teams that Xpectra serves, with a comparable upload and review flow.',
}
export const citations = {
  'Bench Ledger': [{ url: 'https://bench-ledger.example/about', title: 'Bench Ledger about page' }],
  'Signal Archive': [
    { url: 'https://signal-archive.example/product', title: 'Signal Archive product page' },
    { url: 'https://signal-archive.example/blog/run-comparison', title: 'Comparing test runs' },
  ],
  'Trace Harbor': [{ url: 'https://trace-harbor.example/docs/telemetry', title: '' }],
}

export function research(): Discovery {
  return {
    url: 'https://xpectraflow.com/',
    status: 'ready',
    profile: {
      name: 'Xpectra',
      url: 'https://xpectraflow.com/',
      summary: 'A fixture product that stores and compares hardware test data.',
      category: 'Sensor data infrastructure',
      audience: 'Hardware engineering teams',
      citations: [{ url: 'https://xpectraflow.com/product', title: 'Xpectra product page' }],
    },
    // Research order puts the adjacent product first; the comparison lists direct competitors first.
    competitors: [
      {
        name: 'Bench Ledger',
        url: 'https://bench-ledger.example/',
        reason: reasons['Bench Ledger'],
        relationship: 'adjacent',
        citations: citations['Bench Ledger'],
        domainVerification: { status: 'directory_match', source: 'https://www.wikidata.org/wiki/Q4115189' },
        checkedAt: baselineAt,
        error: 'The pricing page could not be opened.',
      },
      {
        name: 'Signal Archive',
        url: 'https://signal-archive.example/',
        reason: reasons['Signal Archive'],
        relationship: 'direct',
        citations: citations['Signal Archive'],
        domainVerification: { status: 'unverified' },
        checkedAt,
      },
      {
        name: 'Trace Harbor',
        url: 'https://trace-harbor.example/',
        reason: reasons['Trace Harbor'],
        relationship: 'direct',
        citations: citations['Trace Harbor'],
        checkedAt,
      },
    ],
    observations: [
      {
        id: 'observation-pricing',
        product: 'Signal Archive',
        kind: 'pricing',
        title: 'Pricing requires a sales conversation',
        detail: 'Vendor claim observed 2026-12-19: The pricing page asks visitors to contact sales.',
        url: 'https://signal-archive.example/pricing',
        observedAt: checkedAt,
      },
      {
        id: 'observation-compare',
        product: 'Signal Archive',
        kind: 'feature',
        title: 'Compares test runs side by side',
        detail: 'The product page shows several runs on one chart.',
        url: 'https://signal-archive.example/product',
        observedAt: checkedAt,
      },
      {
        id: 'observation-export',
        product: 'Signal Archive',
        kind: 'feature',
        title: 'Exports runs as CSV',
        detail: 'The documentation lists CSV export for every run.',
        url: 'https://signal-archive.example/docs/export',
        observedAt: '2026-12-18T09:00:00.000Z',
      },
      {
        id: 'observation-positioning',
        product: 'Trace Harbor',
        kind: 'positioning',
        title: 'Built for hardware validation teams',
        detail: 'The home page addresses validation engineers.',
        url: 'https://trace-harbor.example/',
        observedAt: checkedAt,
      },
      {
        id: 'observation-own',
        product: 'Xpectra',
        kind: 'feature',
        title: 'Streams sensor data to the cloud',
        detail: 'The product page describes live uploads from test rigs.',
        url: 'https://xpectraflow.com/product',
        observedAt: checkedAt,
      },
    ],
    changes: [
      {
        id: 'change-compare',
        product: 'Signal Archive',
        title: 'New comparison feature',
        before: 'Review one test at a time.',
        after: 'Compare several test runs.',
        url: 'https://signal-archive.example/product',
        detectedAt: checkedAt,
      },
    ],
    coverage: [
      {
        id: 'websites',
        label: 'Product websites',
        status: 'active',
        detail: 'Four product websites checked.',
      },
      { id: 'search', label: 'Web search', status: 'active', detail: 'Search supplied cited suggestions.' },
      {
        id: 'reddit',
        label: 'Reddit feedback',
        status: 'not-connected',
        detail: 'No Reddit feedback has been collected.',
        links: [{ label: 'Search Reddit', url: 'https://www.reddit.com/search/?q=xpectra' }],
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
    lastDiscovered: baselineAt,
    nextCheck,
  }
}

const run = (overrides: Partial<DiscoveryDiagnostics> & Pick<DiscoveryDiagnostics, 'traceId'>) => ({
  operation: 'monitoring' as const,
  startedAt: checkedAt,
  finishedAt: checkedAt,
  durationMs: 42000,
  status: 'success' as const,
  exportState: 'local' as const,
  droppedStages: 0,
  stages: [],
  ...overrides,
})

/** Owner-only run history, newest first: a partial check, a synthetic evaluation run and the search. */
export function discoveryRuns(): DiscoveryDiagnostics[] {
  return [
    run({
      traceId: 'c'.repeat(32),
      status: 'partial',
      failureStage: 'monitoring_read',
      failureCode: 'read_failed',
      stages: [
        {
          stage: 'monitoring_read',
          status: 'failed',
          durationMs: 1200,
          failureCode: 'read_failed',
          metrics: { failedPageCount: 1 },
        },
        { stage: 'change_detection', status: 'success', durationMs: 300, metrics: {} },
      ],
    }),
    run({ traceId: 'd'.repeat(32), synthetic: true, startedAt: '2026-12-18T08:30:00.000Z' }),
    run({ traceId: 'b'.repeat(32), operation: 'discovery', startedAt: baselineAt, finishedAt: baselineAt }),
  ]
}

/** A record of customer evidence about one product, for set-up workspaces. */
export function record(product: string, text: string): Evidence {
  return {
    id: 'record-' + product.toLowerCase().replace(/\W+/g, '-'),
    sourceId: 'manual',
    revision: 1,
    importedAt: '2026-12-18T09:00:00.000Z',
    expiresAt: '2027-03-18T09:00:00.000Z',
    text,
    product,
    kind: 'interview',
    date: '2026-12-17T09:00:00.000Z',
    country: 'US',
    language: 'en',
  }
}

/** The owner-only portfolio summary the server sends with each workspace. */
export function overviewOf(workspace: Workspace): Overview {
  const site = workspace.discovery
  return {
    evidence: workspace.evidence.length,
    findings: workspace.analysis?.findings.length ?? 0,
    due: workspace.product.due,
    planned: 0,
    followUps: 0,
    issues: 0,
    approved: false,
    needsRefresh: false,
    country: workspace.product.country,
    ...(site && {
      website: {
        status: site.status,
        competitors: site.competitors.length,
        changes: site.changes.length,
        monitoring: site.monitoring,
        lastChecked: site.lastChecked,
        nextCheck: site.nextCheck,
      },
    }),
  }
}

/**
 * A website-research workspace. By default customer research is not set up yet
 * (`setupRequired`), like a workspace created from a website.
 */
export function websiteAccount({
  role = 'owner',
  setup = false,
  discovery = research(),
}: { role?: Role; setup?: boolean; discovery?: Discovery | null } = {}): Snapshot {
  const workspace = blank(workspaceId, {
    name: 'Xpectra',
    question: setup ? 'Which test-data problem should we solve next?' : '',
    country: setup ? 'US' : '',
    due: date(7),
    options: '',
    competitors: [],
  })
  if (!setup) workspace.setupRequired = true
  if (discovery) workspace.discovery = discovery
  return {
    user: { name: 'Fixture ' + role, role, local: false },
    workspace,
    workspaces: [
      {
        id: workspace.id,
        name: workspace.product.name,
        demo: false,
        ...(role === 'owner' && { overview: overviewOf(workspace) }),
      },
    ],
    ...(role === 'owner'
      ? {
          diagnostics: {
            mastra: false,
            gateway: false,
            supabase: false,
            scheduler: 'off' as const,
            history: 'workspace' as const,
            runs: [],
            discoveryRuns: discoveryRuns(),
          },
        }
      : {}),
  }
}

/**
 * Serves the snapshot from a browser clock pinned to `fixtureNow`. Writes go to `post`; without
 * one, any write fails loudly.
 */
export async function serve(page: Page, state: Snapshot, post?: (route: Route) => Promise<unknown>) {
  await page.clock.setFixedTime(fixtureNow)
  await page.route('**/api/studio*', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: state })
      : post
        ? post(route)
        : route.fulfill({ status: 500, json: { error: 'Unexpected write in a read-only fixture.' } }),
  )
}

/** Every non-GET request to the app's API, e.g. to prove that viewing never writes. */
export function recordWrites(page: Page) {
  const writes: string[] = []
  page.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (request.method() !== 'GET' && pathname.startsWith('/api/'))
      writes.push(request.method() + ' ' + pathname + ' ' + (request.postData() ?? ''))
  })
  return writes
}

/** Horizontal overflow of the page and of every open dialog, in CSS pixels. */
export async function overflow(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  return page.evaluate(() =>
    Math.max(
      document.documentElement.scrollWidth - innerWidth,
      ...Array.from(
        document.querySelectorAll('dialog[open]'),
        (dialog) => dialog.scrollWidth - dialog.clientWidth,
      ),
    ),
  )
}
