import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { State } from '../lib/server/db'
import type { SitePage } from '../lib/discovery/site'

// Use fresh local storage before importing the scheduler. These tests never read
// a developer's workspace, hosted database, or provider credentials.
const directory = await mkdtemp(join(tmpdir(), 'siftwake-discovery-maintenance-'))
Object.assign(process.env, {
  HELION_DATA_DIR: directory,
  HELION_LOCAL: '1',
  HELION_SCHEDULER: 'inngest',
})
for (const key of ['HELION_STORAGE', 'HELION_DATABASE_URL', 'HELION_OWNER_KEY', 'HELION_DATA_KEY', 'VERCEL'])
  delete process.env[key]

const { db, get, insert, Problem } = await import('../lib/server/db')
const { blank, day, iso, date } = await import('../lib/server/example')
const { checkWorkspace, maintenanceDue } = await import('../lib/server/scheduler')
const { checkDiscovery, discoveryDue } = await import('../lib/server/discovery')
const { SiteReadError } = await import('../lib/discovery/site')

after(async () => {
  try {
    await (await db()).close()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

const fixed = new Date('2026-12-19T06:00:00.000Z')
const target = 'https://sensor.example/'
const competitor = 'https://telemetry.example/'

function monitored(id: string): State {
  const w = blank(id, {
    name: 'Sensor',
    country: 'US',
    question: 'Which telemetry product and pricing changes should we investigate?',
    due: date(7),
    options: '',
    competitors: [{ name: 'Telemetry', url: competitor, job: 'Validate sensor data' }],
  })
  w.discovery = {
    url: target,
    status: 'ready',
    profile: {
      name: 'Sensor',
      url: target,
      summary: 'Sensor data infrastructure for engineering teams.',
      category: 'Sensor telemetry infrastructure',
      audience: 'Hardware engineering teams',
    },
    competitors: [
      {
        name: 'Telemetry',
        url: competitor,
        reason: 'Sensor telemetry processing',
        relationship: 'direct',
        citations: [],
      },
    ],
    observations: [],
    changes: [],
    coverage: [],
    monitoring: true,
    lastChecked: iso(-1),
    lastDiscovered: iso(-1),
    nextCheck: iso(),
  }
  w.discoverySnapshots = [
    { product: 'Sensor', url: target, title: 'Sensor', text: 'Validate sensor data.', fetchedAt: iso(-1) },
    {
      product: 'Telemetry',
      url: competitor,
      title: 'Telemetry',
      text: 'Stream engineering telemetry.',
      fetchedAt: iso(-1),
    },
    {
      product: 'Telemetry',
      url: competitor + 'pricing',
      title: 'Plans',
      text: 'Starter costs $99 per month.',
      fetchedAt: iso(-1),
    },
  ]
  return w
}

function readPage(url: string): Promise<SitePage> {
  return Promise.resolve({
    url,
    title: url.endsWith('/pricing') ? 'Plans' : url === target ? 'Sensor' : 'Telemetry',
    description: '',
    text: url.endsWith('/pricing')
      ? 'Starter costs $129 per month.'
      : url === target
        ? 'Validate sensor data.'
        : 'Stream engineering telemetry.',
    links: [],
    fetchedAt: iso(),
  })
}

test('maintenance recognizes due discovery and excludes paused, future, missing and demo schedules', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: fixed })
  const w = monitored('due-gating')
  assert.equal(discoveryDue(w), true)
  assert.equal(maintenanceDue(w), true)

  const variants: State[] = [
    { ...w, demo: true },
    { ...w, discovery: undefined },
    { ...w, discovery: { ...w.discovery!, monitoring: false } },
    { ...w, discovery: { ...w.discovery!, nextCheck: iso(1) } },
    { ...w, discovery: { ...w.discovery!, nextCheck: undefined } },
    { ...w, discovery: { ...w.discovery!, nextCheck: 'invalid date' } },
  ]
  for (const current of variants) {
    assert.equal(discoveryDue(current), false)
    assert.equal(maintenanceDue(current), false)
  }
})

test('scheduled discovery persists snapshots, changes and its next check once', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: fixed })
  const w = monitored('persist-discovery')
  await insert(w)
  const reads: string[] = []
  let checks = 0
  const dependencies = {
    async checkDiscovery(current: State) {
      checks++
      await checkDiscovery(current, {
        async read(url) {
          reads.push(url)
          return readPage(url)
        },
      })
    },
  }

  assert.equal(await checkWorkspace(w.id, dependencies), true)
  const saved = await get(w.id)
  assert.equal(saved.revision, w.revision + 1)
  assert.equal(saved.lastScheduled, fixed.toISOString())
  assert.equal(saved.discovery?.lastChecked, fixed.toISOString())
  assert.equal(saved.discovery?.nextCheck, new Date(fixed.getTime() + day).toISOString())
  assert.equal(saved.discovery?.status, 'ready')
  assert.equal(saved.discovery?.changes.length, 1)
  assert.equal(saved.discovery?.changes[0].title, 'Pricing page text changed')
  assert.match(saved.discovery?.changes[0].before ?? '', /\$99/)
  assert.match(saved.discovery?.changes[0].after ?? '', /\$129/)
  assert.equal(
    saved.discoverySnapshots?.find((page) => page.url.endsWith('/pricing'))?.text,
    'Starter costs $129 per month.',
  )
  assert.deepEqual(reads.sort(), [target, competitor, competitor + 'pricing'].sort())
  assert.equal(maintenanceDue(saved), false)
  assert.equal(await checkWorkspace(w.id, dependencies), false)
  assert.equal(checks, 1)
  assert.equal((await get(w.id)).revision, saved.revision)
})

test('paused, future and demo workspaces do not run discovery or commit', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: fixed })
  for (const state of ['paused', 'future', 'demo']) {
    const w = monitored('skip-' + state)
    if (state === 'paused') w.discovery!.monitoring = false
    if (state === 'future') w.discovery!.nextCheck = iso(1)
    if (state === 'demo') w.demo = true
    await insert(w)
    assert.equal(
      await checkWorkspace(w.id, {
        async checkDiscovery() {
          assert.fail('An inactive discovery schedule must not run.')
        },
      }),
      false,
    )
    assert.equal((await get(w.id)).revision, w.revision)
  }
})

test('website monitoring allows two feed scans, then a later pass scans four remaining feeds', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: fixed })
  const w = monitored('bounded-feeds')
  const prefix = 'DISCOVERY_MAINTENANCE_OFFLINE_APPLE'
  const ids = Array.from({ length: 6 }, (_, i) => 'apple-' + i)
  for (const id of ids)
    w.sources.push({
      ...w.sources[0],
      id,
      provider: 'apple',
      product: w.product.name,
      configKey: prefix,
    })
  w.sources.push({
    ...w.sources[0],
    id: 'revoked',
    provider: 'apple',
    product: w.product.name,
    configKey: '',
  })
  const config = {
    [prefix + '_WORKSPACE']: w.id,
    [prefix + '_PROVIDER']: 'apple',
    [prefix + '_APP_ID']: '1',
    [prefix + '_ISSUER_ID']: 'fixture',
    [prefix + '_KEY_ID']: 'fixture',
    // Invalid fixture key fails local validation before any provider request.
    [prefix + '_PRIVATE_KEY']: 'invalid fixture',
  }
  Object.assign(process.env, config)
  t.after(() => {
    for (const key of Object.keys(config)) delete process.env[key]
  })
  await insert(w)
  let checks = 0
  const dependencies = {
    async checkDiscovery(current: State) {
      checks++
      await checkDiscovery(current, { read: readPage })
    },
  }
  assert.equal(await checkWorkspace(w.id, dependencies), true)
  const first = await get(w.id)
  assert.equal(first.runs.length, 2)
  assert.deepEqual(first.runs.map((run) => run.sourceId).sort(), ids.slice(0, 2))
  assert.deepEqual(Object.keys(first.scheduledRuns ?? {}).sort(), [...ids.slice(0, 2), 'revoked'])
  assert.equal(first.sources.find((source) => source.id === 'revoked')?.enabled, false)
  assert.equal(maintenanceDue(first), true)

  t.mock.timers.tick(15 * 60000)
  assert.equal(await checkWorkspace(w.id, dependencies), true)
  const second = await get(w.id)
  assert.equal(checks, 1)
  assert.equal(second.runs.length, 6)
  assert.deepEqual(
    second.runs
      .slice(0, 4)
      .map((run) => run.sourceId)
      .sort(),
    ids.slice(2),
  )
  assert.ok(second.runs.every((run) => run.status === 'failed'))
  for (const id of ids.slice(0, 2)) assert.equal(second.scheduledRuns?.[id], first.scheduledRuns?.[id])
  for (const id of ids.slice(2)) assert.equal(second.scheduledRuns?.[id], iso())
  assert.equal(second.scheduledRuns?.revoked, first.scheduledRuns?.revoked)
  assert.equal(second.sources.find((source) => source.id === 'revoked')?.enabled, false)
  assert.equal(second.discovery?.lastChecked, first.discovery?.lastChecked)
})

test('daily Vercel monitoring still runs when the next cron arrives earlier within the hour', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-19T06:45:00.000Z') })
  process.env.HELION_SCHEDULER = 'vercel'
  t.after(() => {
    process.env.HELION_SCHEDULER = 'inngest'
  })
  const w = monitored('daily-earlier-in-hour')
  await insert(w)
  let checks = 0
  const dependencies = {
    async checkDiscovery(current: State) {
      checks++
      await checkDiscovery(current, { read: readPage })
    },
  }
  assert.equal(await checkWorkspace(w.id, dependencies), true)
  const first = await get(w.id)
  assert.equal(discoveryDue(first), false)
  assert.equal(maintenanceDue(first), false)
  assert.equal(await checkWorkspace(w.id, dependencies), false)

  t.mock.timers.tick(day - 30 * 60000)
  assert.ok(Date.now() < Date.parse(first.discovery!.nextCheck!))
  assert.equal(discoveryDue(first), true)
  assert.equal(maintenanceDue(first), true)
  assert.equal(await checkWorkspace(w.id, dependencies), true)
  const second = await get(w.id)
  assert.equal(checks, 2)
  assert.equal(second.discovery?.lastChecked, '2026-12-20T06:15:00.000Z')
  assert.equal(second.discovery?.nextCheck, '2026-12-21T06:15:00.000Z')
  assert.equal(maintenanceDue(second), false)
})

test('blocked pages retain their old baseline and save failure coverage without reporting changes', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: fixed })
  const w = monitored('blocked-discovery')
  await insert(w)
  assert.equal(
    await checkWorkspace(w.id, {
      checkDiscovery: (current) =>
        checkDiscovery(current, {
          async read() {
            throw new SiteReadError('This website does not allow this automated check.')
          },
        }),
    }),
    true,
  )
  const saved = await get(w.id)
  assert.equal(saved.discovery?.status, 'failed')
  assert.equal(saved.discovery?.coverage.find((entry) => entry.id === 'websites')?.status, 'blocked')
  assert.equal(saved.discovery?.changes.length, 0)
  assert.deepEqual(saved.discoverySnapshots, w.discoverySnapshots)
  assert.equal(saved.discovery?.lastChecked, iso())
  assert.equal(saved.discovery?.nextCheck, iso(1))
  assert.equal(maintenanceDue(saved), false)
})

test('discovery runs inside the workspace lease and overlapping checks cannot commit twice', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: fixed })
  const w = monitored('leased-discovery')
  await insert(w)
  let release!: () => void
  let entered!: () => void
  const hold = new Promise<void>((resolve) => {
    release = resolve
  })
  const started = new Promise<void>((resolve) => {
    entered = resolve
  })
  let checks = 0
  const dependencies = {
    async checkDiscovery(current: State) {
      checks++
      entered()
      await hold
      await checkDiscovery(current, { read: readPage })
    },
  }
  const first = checkWorkspace(w.id, dependencies)
  await started
  try {
    await assert.rejects(
      () => checkWorkspace(w.id, dependencies),
      (error: unknown) => error instanceof Problem && error.status === 409,
    )
  } finally {
    release()
  }
  assert.equal(await first, true)
  assert.equal(await checkWorkspace(w.id, dependencies), false)
  assert.equal(checks, 1)
  assert.equal((await get(w.id)).revision, w.revision + 1)
})

test('evidence expiry still runs before discovery and is saved in the same commit', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: fixed })
  const w = monitored('purge-with-discovery')
  w.sources[0].expires = date(-1)
  w.sources[0].since = iso(-1)
  w.cursors.manual = iso(-1)
  w.evidence.push({
    id: 'expired',
    sourceId: 'manual',
    revision: 1,
    product: w.product.name,
    kind: 'interview',
    text: 'Expired internal test note.',
    date: iso(-1),
    importedAt: iso(-1),
    expiresAt: iso(),
  })
  w.approved = { by: 'Fixture reviewer', at: iso(-1) }
  w.lastMonday = '2026-12-14'
  await insert(w)
  assert.equal(
    await checkWorkspace(w.id, {
      async checkDiscovery(current) {
        assert.equal(current.evidence.length, 0)
        assert.equal(current.sources[0].enabled, false)
        await checkDiscovery(current, { read: readPage })
      },
    }),
    true,
  )
  const saved = await get(w.id)
  assert.equal(saved.revision, w.revision + 1)
  assert.equal(saved.evidence.length, 0)
  assert.equal(saved.sources[0].enabled, false)
  assert.equal(saved.sources[0].since, undefined)
  assert.equal(saved.cursors.manual, undefined)
  assert.equal(saved.approved, undefined)
  assert.equal(saved.lastMonday, w.lastMonday)
  assert.equal(saved.discovery?.lastChecked, iso())
})

test('a website-only check preserves an approved export until evidence expires', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: fixed })
  const { refresh, markdown } = await import('../lib/server/research')
  const w = monitored('approved-monitoring')
  w.sources[0].exportAllowed = true
  w.evidence = [
    {
      id: 'review',
      sourceId: 'manual',
      revision: 1,
      importedAt: iso(),
      expiresAt: iso(1),
      product: w.product.name,
      text: 'Export failed',
      language: 'en',
      country: 'US',
      date: iso(-1),
      kind: 'review',
      classification: { theme: 'Export & delivery', sentiment: 'negative', by: 'owner', at: iso() },
    },
  ]
  await refresh(w)
  w.approved = { by: 'owner', at: iso() }
  assert.ok(markdown(w))
  await insert(w)
  const checks = { checkDiscovery: (current: State) => checkDiscovery(current, { read: readPage }) }
  assert.equal(await checkWorkspace(w.id, checks), true)
  const saved = await get(w.id)
  assert.equal(saved.discovery?.changes.length, 1)
  assert.deepEqual(saved.approved, w.approved)
  assert.deepEqual(saved.analysis, JSON.parse(JSON.stringify(w.analysis)))
  assert.ok(markdown(saved))
  t.mock.timers.tick(day)
  await checkWorkspace(w.id, checks)
  assert.equal((await get(w.id)).approved, undefined)
})

test('processing scheduled SQL targets reads no unrelated workspace payloads', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: fixed })
  const { dueTargets, checkTarget } = await import('../lib/server/scheduler')
  const store = await db()
  const before = new Set(await dueTargets())
  for (let i = 0; i < 6; i++) {
    const w = blank('scheduled-' + i, monitored('seed').product)
    if (i < 2) w.sources[0].expires = date(-1)
    await insert(w)
  }
  const selected = (await dueTargets()).filter((token) => !before.has(token))
  assert.equal(selected.length, 2)
  const query = store.sql
  let payloads = 0
  t.mock.method(store, 'sql', async (sql: string, args?: unknown[]) => {
    const rows = await query(sql, args)
    payloads += rows.filter((row) => 'payload' in row).length
    return rows
  })
  for (const token of selected) assert.equal(await checkTarget(token), true)
  assert.equal(payloads, 2)
  assert.equal(await checkTarget('unknown'), false)
  assert.equal(await checkTarget(selected[0]), false)
})

test('existing SQL workspaces keep their scheduled handles after the index upgrade', async () => {
  const { dueTargets, checkTarget } = await import('../lib/server/scheduler')
  const prior = new Set(await dueTargets())
  const w = blank('before-index', monitored('seed').product)
  w.sources[0].expires = date(-1)
  await insert(w)
  const [token] = (await dueTargets()).filter((item) => !prior.has(item))
  const store = await db()
  await store.sql('ALTER TABLE studio_workspace DROP COLUMN maintenance_token')
  await store.close()
  assert.equal(await checkTarget(token), true)
  assert.equal((await get(w.id)).sources[0].enabled, false)
})
