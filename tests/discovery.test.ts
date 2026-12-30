import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { blank, date, day } from '../lib/server/example'
import { changedPage, checkDiscovery, discover, reserveDiscovery } from '../lib/server/discovery'
import { CompetitorResearchError } from '../lib/discovery/intelligence'
import { SiteReadError, type SitePage } from '../lib/discovery/site'
import type { Identity } from '../lib/server/auth'

const now = Date.parse('2026-12-19T10:00:00Z')
const workspace = () =>
  blank('research-fixture', {
    name: 'My research',
    country: '',
    question: '',
    due: date(7),
    options: '',
    competitors: [],
  })
const page = (
  url: string,
  text = 'Sensor testing\nAnalyze telemetry with shared dashboards.',
  at = now,
): SitePage => ({
  url,
  title: 'Sensor platform',
  description: 'Hardware telemetry software',
  text,
  fetchedAt: new Date(at).toISOString(),
  links: [],
})
const report = {
  profile: {
    name: 'SensorWorks',
    url: 'https://sensorworks.example/',
    summary: 'Vendor describes a hardware telemetry platform.',
    category: 'Hardware telemetry',
    audience: 'Test engineers',
  },
  competitors: [
    {
      name: 'TestLab',
      url: 'https://testlab.example/',
      reason: 'A competing hardware telemetry analysis product.',
      relationship: 'direct' as const,
      citations: [{ url: 'https://testlab.example/', title: 'Official product page' }],
    },
  ],
  observations: [
    {
      product: 'TestLab',
      kind: 'feature' as const,
      title: 'Vendor describes shared dashboards',
      detail: 'TestLab says it supports shared test-data dashboards.',
      url: 'https://testlab.example/',
    },
  ],
}

test('website discovery establishes a real baseline without creating reviews or guessing a market', async () => {
  const w = workspace()
  w.setupRequired = true
  let calls = 0
  const read = async (url: string) => ({
    ...page(url),
    links: [{ url: new URL('/pricing', url).href, label: 'Pricing' }],
  })
  await discover(w, 'sensorworks.example', {
    read,
    research: async () => {
      calls++
      return structuredClone(report)
    },
    now: () => now,
  })
  assert.equal(calls, 1)
  assert.equal(w.discovery?.status, 'ready')
  assert.equal(w.product.name, 'SensorWorks')
  assert.equal(w.product.country, '')
  assert.equal(w.setupRequired, true)
  assert.equal(w.product.competitors[0].name, 'TestLab')
  assert.deepEqual(w.evidence, [])
  assert.deepEqual(w.discovery?.changes, [])
  assert.equal(w.discoverySnapshots?.length, 4)
  assert.equal(w.discovery?.monitoring, true)
  assert.equal(w.discovery?.nextCheck, new Date(now + day).toISOString())
  assert.equal(w.discovery?.coverage.find((c) => c.id === 'reddit')?.status, 'not-connected')
  assert.equal(w.discovery?.coverage.find((c) => c.id === 'meta')?.status, 'not-connected')
  assert.equal(w.discovery?.observations[0].observedAt, new Date(now).toISOString())
})

test('daily checks retain failed baselines, retry failed secondary pages, and record only successful text changes', async () => {
  const w = workspace()
  await discover(w, report.profile.url, {
    now: () => now,
    research: async () => structuredClone(report),
    read: async (url) => {
      if (url.endsWith('/pricing')) throw new SiteReadError('Pricing is temporarily unavailable.')
      return { ...page(url), links: [{ url: new URL('/pricing', url).href, label: 'Pricing' }] }
    },
  })
  const baseline = structuredClone(w.discoverySnapshots)
  assert.equal(w.discovery?.status, 'partial')
  assert.equal(w.discoveryTargets?.length, 4)
  const checked: string[] = []
  await checkDiscovery(w, {
    now: () => now + day,
    read: async (url) => {
      checked.push(url)
      if (url === report.competitors[0].url)
        throw new SiteReadError('The website restricts automated access.')
      return page(url, 'Sensor testing\nAnalyze telemetry with collaborative dashboards.', now + day)
    },
  })
  assert.equal(checked.length, 4)
  assert.equal(
    w.discovery?.changes.length,
    1,
    'Newly readable pricing pages establish baselines, not changes',
  )
  assert.match(w.discovery!.changes[0].before, /shared dashboards/)
  assert.match(w.discovery!.changes[0].after, /collaborative dashboards/)
  assert.deepEqual(
    w.discoverySnapshots?.find((p) => p.url === report.competitors[0].url),
    baseline?.find((p) => p.url === report.competitors[0].url),
  )
  assert.equal(w.discovery?.competitors[0].checkedAt, new Date(now).toISOString())
  assert.match(w.discovery!.competitors[0].error!, /restricts/)
  const before = structuredClone(w.discoverySnapshots)
  await checkDiscovery(w, {
    now: () => now + 2 * day,
    read: async () => {
      throw new SiteReadError('Unavailable')
    },
  })
  assert.deepEqual(w.discoverySnapshots, before)
  assert.equal(w.discovery?.changes.length, 1)
  assert.equal(w.discovery?.status, 'failed')
  assert.equal(w.discovery?.nextCheck, new Date(now + 3 * day).toISOString())
})

test('failed AI rediscovery preserves verified competitors, observations and snapshots', async () => {
  const w = workspace()
  await discover(w, report.profile.url, {
    read: async (url) => page(url),
    research: async () => structuredClone(report),
    now: () => now,
  })
  const previous = structuredClone(w)
  await discover(w, report.profile.url, {
    read: async (url) => page(url),
    research: async () => {
      throw new CompetitorResearchError('unavailable')
    },
    now: () => now + day,
  })
  assert.deepEqual(w.discovery?.competitors, previous.discovery?.competitors)
  assert.deepEqual(w.discovery?.observations, previous.discovery?.observations)
  assert.deepEqual(w.discoverySnapshots, previous.discoverySnapshots)
  assert.equal(w.discovery?.lastDiscovered, previous.discovery?.lastDiscovered)
  assert.match(w.discovery!.error!, /temporarily unavailable/)
  const empty = workspace()
  await discover(empty, report.profile.url, {
    read: async () => {
      throw new Error('Secret provider details')
    },
    now: () => now,
  })
  assert.equal(empty.discovery?.status, 'failed')
  assert.equal(empty.discovery?.monitoring, false)
  assert.doesNotMatch(empty.discovery!.error!, /Secret/)
  await discover(empty, report.profile.url, {
    read: async () => {
      throw new SiteReadError('Unavailable')
    },
    now: () => now + 60000,
  })
  assert.equal(empty.discovery?.status, 'failed', 'Repeated failures are not a partial verified landscape')
  await discover(empty, report.profile.url, {
    read: async (url) => page(url),
    research: async () => structuredClone(report),
    now: () => now + day,
  })
  assert.equal(empty.discovery?.monitoring, true, 'First successful retry enables monitoring')
  empty.discovery!.monitoring = false
  await discover(empty, report.profile.url, {
    read: async (url) => page(url),
    research: async () => structuredClone(report),
    now: () => now + 2 * day,
  })
  assert.equal(empty.discovery?.monitoring, false, 'An intentional pause survives rediscovery')
})

test('website comparisons ignore whitespace and show removed text', async () => {
  const old = {
    product: 'SensorWorks',
    url: report.profile.url,
    title: 'Page',
    text: 'First line\nSecond line',
    fetchedAt: new Date(now).toISOString(),
  }
  assert.equal(changedPage(old, { ...old, text: ' First   line Second line ' }), undefined)
  const removed = changedPage(old, { ...old, text: 'First line' })
  assert.match(removed!.before, /Second line/)
  assert.match(removed!.after, /no longer present/)
})

test('an unreadable target uses grounded indexed research without creating a false website baseline', async () => {
  const w = workspace()
  let searches = 0
  await discover(w, report.profile.url, {
    now: () => now,
    read: async (url) => {
      if (url === report.profile.url) throw new SiteReadError('The website restricts automated access.')
      return page(url)
    },
    research: async (target) => {
      searches++
      assert.equal(target.text, '')
      assert.equal(target.url, report.profile.url)
      return {
        ...structuredClone(report),
        profile: {
          ...report.profile,
          citations: [{ url: report.profile.url, title: 'Official SensorWorks product source' }],
        },
      }
    },
  })
  assert.equal(searches, 1)
  assert.equal(w.discovery?.targetSource, 'indexed')
  assert.equal(w.discovery?.status, 'partial')
  assert.equal(w.discovery?.monitoring, true)
  assert.equal(
    w.discoverySnapshots?.some((item) => item.url === report.profile.url),
    false,
  )
  assert.equal(
    w.discoveryTargets?.some((item) => item.url === report.profile.url),
    true,
  )
  assert.match(w.discovery!.coverage.find((item) => item.id === 'search')!.detail, /indexed official/)
  assert.equal(w.discoveryRuns?.length, 1)
  assert.equal(w.discoveryRuns![0].status, 'partial')
  assert.equal(w.discoveryRuns![0].stages[0].failureCode, 'read_failed')
  assert.equal(w.discoveryRuns![0].failureStage, 'competitor_read')
  assert.doesNotMatch(JSON.stringify(w.discoveryRuns), /sensorworks|testlab|restricts automated/i)
})

test('unverified indexed targets fail honestly and safe diagnostics survive caught failures', async () => {
  const w = workspace()
  await discover(w, report.profile.url, {
    read: async () => {
      throw new SiteReadError('Unavailable')
    },
    research: async (_site, options) => {
      return options!.trace!.stage('report_validation', async () => {
        throw new CompetitorResearchError('target_unverified')
      })
    },
    now: () => now,
  })
  assert.equal(w.discovery?.status, 'failed')
  assert.equal(w.discovery?.lastDiscovered, undefined)
  assert.equal(w.discoverySnapshots, undefined)
  assert.equal(w.discovery?.monitoring, false)
  assert.match(w.discovery!.error!, /could not verify/)
  const run = w.discoveryRuns![0]
  assert.equal(run.status, 'failed')
  assert.equal(run.failureCode, 'target_unverified')
  assert.equal(run.failureStage, 'report_validation')
  assert.match(run.traceId, /^[a-f0-9]{32}$/)
  assert.equal(
    run.stages.find((item) => item.stage === 'report_validation')?.failureCode,
    'target_unverified',
  )
})

test('monitoring and discovery retain only twenty safe owner diagnostic runs', async () => {
  const w = workspace()
  await discover(w, report.profile.url, {
    read: async (url) => page(url),
    research: async () => structuredClone(report),
    now: () => now,
  })
  for (let i = 0; i < 21; i++)
    await checkDiscovery(w, { read: async (url) => page(url), now: () => now + i * day })
  assert.equal(w.discoveryRuns?.length, 20)
  assert.ok(w.discoveryRuns!.every((item) => item.operation === 'monitoring'))
  assert.ok(w.discoveryRuns!.every((item) => item.stages.some((stage) => stage.stage === 'change_detection')))
})

test('successful monitoring does not inherit an earlier search warning as a new read failure', async () => {
  const w = workspace()
  await discover(w, report.profile.url, {
    read: async (url) => page(url),
    research: async () => structuredClone(report),
    now: () => now,
  })
  w.discovery!.researchStatus = 'partial'
  await checkDiscovery(w, { read: async (url) => page(url), now: () => now + day })
  assert.equal(w.discovery?.status, 'partial')
  assert.equal(w.discoveryRuns![0].status, 'success')
  assert.equal(w.discoveryRuns![0].failureCode, undefined)
})

test('discovery cannot relabel a product already linked to imported feeds', async () => {
  const w = workspace()
  w.product.name = 'Existing research product'
  w.sources.push({ ...w.sources[0], id: 'existing-feed', provider: 'licensed', product: w.product.name })
  const product = structuredClone(w.product)
  await discover(w, report.profile.url, {
    read: async (url) => page(url),
    research: async () => structuredClone(report),
    now: () => now,
  })
  assert.equal(w.discovery?.status, 'failed')
  assert.match(w.discovery!.error!, /different product/)
  assert.deepEqual(w.product, product)
  assert.equal(w.discoverySnapshots, undefined)
})

test('search reservations enforce persistent cooldowns and account-wide daily limits including failures', () => {
  const w = workspace()
  reserveDiscovery(w, [], now)
  assert.throws(() => reserveDiscovery(w, [w], now + 1000), /five minutes/)
  reserveDiscovery(w, [w], now + 6 * 60000)
  reserveDiscovery(w, [w], now + 12 * 60000)
  assert.throws(() => reserveDiscovery(w, [w], now + 18 * 60000), /three competitor/)
  const others = Array.from({ length: 10 }, (_, i) => ({
    ...workspace(),
    id: 'other-' + i,
    discoveryAttempts: [new Date(now).toISOString()],
  }))
  assert.throws(() => reserveDiscovery(workspace(), others, now), /ten competitor/)
  reserveDiscovery(w, [w, ...others], now + 2 * day)
  assert.equal(w.discoveryAttempts?.length, 1)
})

test('new actions respect workspace ownership and raw page storage never enters a client snapshot', async (t) => {
  for (const name of [
    'HELION_DATABASE_URL',
    'HELION_STORAGE',
    'HELION_OWNER_KEY',
    'HELION_DATA_KEY',
    'VERCEL',
    'VERCEL_ENV',
    'HELION_METRICS_URL',
  ])
    delete process.env[name]
  process.env.HELION_LOCAL = '1'
  const directory = await mkdtemp(join(tmpdir(), 'siftwake-discovery-access-'))
  process.env.HELION_DATA_DIR = directory
  const { db, insert, get } = await import('../lib/server/db')
  const { execute, snapshot } = await import('../lib/server/studio')
  const connection = await db()
  t.after(async () => {
    await connection.close()
    await rm(directory, { recursive: true, force: true })
  })
  const owner: Identity = {
    role: 'owner',
    name: 'Owner',
    local: false,
    accountId: 'a1000000-0000-4000-8000-000000000001',
  }
  const other: Identity = { ...owner, accountId: 'b2000000-0000-4000-8000-000000000002' }
  const w = workspace()
  w.accountId = owner.accountId
  w.setupRequired = true
  await discover(w, report.profile.url, {
    read: async (url) => page(url),
    research: async () => structuredClone(report),
    now: () => now,
  })
  w.discoveryAttempts = [new Date(now).toISOString()]
  await insert(w)
  const before = await get(w.id)
  for (const action of ['discover', 'discoveryRefresh', 'discoveryMonitor']) {
    await assert.rejects(
      execute(other, {
        workspace: w.id,
        revision: w.revision,
        action,
        url: report.profile.url,
        enabled: true,
      }),
      /No access/,
    )
    await assert.rejects(
      execute(
        { name: 'Analyst', role: 'analyst', local: false, scope: w.id },
        { workspace: w.id, revision: w.revision, action, url: report.profile.url, enabled: true },
      ),
      /Owner access/,
    )
  }
  assert.deepEqual(await get(w.id), before)
  const result = await snapshot(owner, w.id)
  for (const field of [
    'accountId',
    'discoverySnapshots',
    'discoveryAttempts',
    'discoveryTargets',
    'discoveryRuns',
  ])
    assert.equal(field in result.workspace, false)
  assert.equal(result.diagnostics?.discoveryRuns?.length, 1)
  const analystSnapshot = await snapshot(
    { name: 'Analyst', role: 'analyst', local: false, scope: w.id },
    w.id,
  )
  assert.equal(analystSnapshot.diagnostics, undefined)
  assert.equal('discoveryRuns' in analystSnapshot.workspace, false)
  const paused = await execute(owner, {
    workspace: w.id,
    revision: w.revision,
    action: 'discoveryMonitor',
    enabled: false,
  })
  assert.equal(paused.data.workspace.discovery?.monitoring, false)
  assert.equal(paused.data.workspace.discovery?.nextCheck, undefined)
  assert.equal(paused.data.workspace.product.country, '')

  const legacy = workspace()
  legacy.id = 'legacy-discovery'
  legacy.accountId = owner.accountId
  legacy.product.name = 'P'.repeat(71)
  legacy.product.competitors = [
    { name: 'X'.repeat(71), job: '', url: 'https://x.example/' + 'x'.repeat(500) },
  ]
  await insert(legacy)
  const edits = { ...legacy.product, country: 'US', question: 'What changed?' }
  const save = (competitor: string) =>
    execute(owner, {
      workspace: legacy.id,
      action: 'product',
      revision: legacy.revision,
      product: { ...edits, competitors: [...edits.competitors, { name: competitor, job: '' }] },
    })
  await assert.rejects(save('Y'.repeat(71)), { name: 'ZodError' })
  const saved = await save('Y'.repeat(70))
  assert.equal(saved.data.workspace.product.name, legacy.product.name)
  assert.deepEqual(saved.data.workspace.product.competitors[0], legacy.product.competitors[0])
  assert.equal(saved.data.workspace.product.competitors[1].name, 'Y'.repeat(70))
})

test('discovery keeps full supplier identities while importing only editable research fields', async () => {
  const w = workspace()
  const supplier = structuredClone(report)
  supplier.profile.name = 'P'.repeat(71)
  supplier.competitors = [
    { ...report.competitors[0], name: 'A'.repeat(70) },
    { ...report.competitors[0], name: 'B'.repeat(71), url: 'https://beta.example/' },
    { ...report.competitors[0], name: 'Gamma', url: 'https://gamma.example/' + 'x'.repeat(500) },
  ]
  await discover(w, report.profile.url, {
    read: async (url) => page(url),
    research: async () => supplier,
    now: () => now,
  })
  assert.equal(w.product.name, 'My research')
  assert.deepEqual(
    w.product.competitors.map((entry) => entry.name),
    ['A'.repeat(70)],
  )
  assert.equal(w.discovery?.profile.name, supplier.profile.name)
  assert.equal(w.discovery?.competitors[1].name, 'B'.repeat(71))
  assert.equal(w.discovery?.competitors[2].url, supplier.competitors[2].url)
})
