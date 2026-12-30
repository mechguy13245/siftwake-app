import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Identity } from '../lib/server/auth'
import type { Workspace } from '../lib/types'

// Set the isolated directory before importing the server or any database driver.
// No inherited database, hosted owner credentials or vendor connection can be used.
const directory = await mkdtemp(join(tmpdir(), 'helion-intel-studio-'))
Object.assign(process.env, { HELION_DATA_DIR: directory, HELION_LOCAL: '1' })
for (const key of ['HELION_STORAGE', 'HELION_DATABASE_URL', 'HELION_OWNER_KEY', 'HELION_DATA_KEY', 'VERCEL'])
  delete process.env[key]
after(async () => {
  try {
    await (await db()).close()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

const { execute, snapshot, initialize } = await import('../lib/server/studio')
const { authenticate, login, session, checkRequest } = await import('../lib/server/auth')
const { lease, commit, db, get, Problem } = await import('../lib/server/db')
const { checkWorkspace, tick } = await import('../lib/server/scheduler')
const { date, iso, day } = await import('../lib/server/example')
const origin = 'http://127.0.0.1:3047'
const req = new Request(origin, { headers: { host: '127.0.0.1:3047' } })
const owner = await login(req)
const policy = {
  id: 'manual',
  name: 'Research notes',
  policy: 'Consented test fixture',
  retentionDays: 30,
  expires: date(90),
  authorized: true,
  exportAllowed: true,
}
const note = {
  text: 'It cost me too many credits to fix a mistake in the generated voice.',
  kind: 'interview',
  product: 'Creator',
  date: date(-1),
  country: 'US',
  language: 'en',
  externalId: 'n1',
}
const errorStatus = (code: number) => (err: unknown) => err instanceof Problem && err.status === code
const action = (w: Workspace, action: string, data: Record<string, unknown> = {}, user: Identity = owner) =>
  execute(user, { workspace: w.id, revision: w.revision, action, ...data })
async function fresh() {
  const created = await execute(owner, {
    action: 'create',
    name: 'Creator',
    country: 'US',
    question: 'Why do people abandon the correction?',
  })
  return created.data.workspace
}
async function add(w: Workspace) {
  return (await action(w, 'note', { record: note, consent: true })).data.workspace
}
async function joinAs(workspace: Workspace, role: 'reviewer' | 'analyst') {
  const { key } = await action(workspace, 'invite', { name: 'Studio ' + role, role })
  assert.ok(key)
  const identity = await login(req, key)
  const token = await session(identity)
  return { identity: await authenticate(req, token), key, token }
}
before(async () => {
  await initialize()
})

test('real local model seeds two watermarked examples and keeps the private workspace empty', async () => {
  const data = await snapshot(owner)
  assert.equal(data.workspaces.length, 3)
  assert.equal(data.workspace.id, 'demo-vidlash')
  for (const id of ['demo-vidlash', 'demo-gateleaf']) {
    const w = (await snapshot(owner, id)).workspace
    assert.equal(w.demo, true)
    assert.match(w.analysis?.model ?? '', /MiniLM/)
    assert.ok(w.analysis?.findings.length)
    for (const o of w.analysis.observations)
      assert.ok(w.evidence.find((e) => e.id === o.evidenceId)?.text.includes(o.excerpt))
    const approved = (await action(w, 'approve')).data.workspace
    assert.match((await action(approved, 'export')).markdown ?? '', /fictional evidence/i)
  }
  await initialize()
  assert.equal((await snapshot(owner)).workspaces.length, 3)
  const privateSpace = (await snapshot(owner, 'studio-vidlash')).workspace
  assert.equal(privateSpace.demo, false)
  assert.equal(privateSpace.evidence.length, 0)
  assert.equal(privateSpace.analysis, undefined)
  await assert.rejects(() => action(privateSpace, 'approve'), /brief/i)
})

test('access stays local, project members cannot switch workspaces, revoked sessions stop working', async () => {
  const w = await fresh()
  const reviewer = await joinAs(w, 'reviewer')
  const a = reviewer.identity
  assert.equal(a.scope, w.id)
  assert.equal(a.role, 'reviewer')
  const view = await snapshot(a)
  assert.deepEqual(
    view.workspaces.map((x) => x.id),
    [w.id],
  )
  assert.deepEqual(view.members, [])
  assert.ok(!('diagnostics' in view))
  assert.ok(!('researchRuns' in view.workspace))
  assert.equal(view.workspace.sources[0].configKey, '')
  assert.notEqual(view.workspace.sources[0].policy, w.sources[0].policy)
  await assert.rejects(() => snapshot(a, 'demo-vidlash'), errorStatus(403))
  await assert.rejects(
    () => execute(a, { workspace: 'demo-vidlash', action: 'approve', revision: 1 }),
    errorStatus(403),
  )
  for (const cmd of ['invite', 'product', 'policy', 'analyze', 'note', 'delete', 'create', 'sync'])
    await assert.rejects(() => action(w, cmd, {}, a), errorStatus(403))
  await action(w, 'revoke', { id: a.memberId })
  await assert.rejects(() => authenticate(req, reviewer.token), errorStatus(401))
  await assert.rejects(() => login(req, reviewer.key), errorStatus(401))
  const remote = new Request('https://studio.example', { headers: { host: 'studio.example' } })
  await assert.rejects(() => authenticate(remote), errorStatus(401))
  const localToken = await session(owner)
  await assert.rejects(() => authenticate(remote, localToken), errorStatus(401))
  const crossOrigin = new Request(origin, {
    method: 'POST',
    headers: {
      host: '127.0.0.1:3047',
      origin: 'https://unrelated.example',
      'content-type': 'application/json',
    },
  })
  assert.throws(() => checkRequest(crossOrigin), errorStatus(403))
})

test('database rejects overlapping jobs, stale snapshots and stale storage revisions', async () => {
  const w = await fresh()
  await lease(w.id, async () => {
    await assert.rejects(() => action(w, 'note', { record: note, consent: true }), errorStatus(409))
  })
  const old = await get(w.id)
  const current = await add(w)
  assert.equal(current.revision, w.revision + 1)
  await assert.rejects(() => action(w, 'delete', { id: current.evidence[0].id }), errorStatus(409))
  await assert.rejects(() => commit(old), errorStatus(409))
  const { sql } = await db()
  const [saved] = await sql('SELECT payload FROM studio_workspace WHERE id=$1', [w.id])
  assert.ok(!String(saved.payload).includes(note.text))
  assert.equal((await get(w.id)).evidence[0].text, note.text)
})

test('CSV replay, privacy, edits and consent remain consistent across snapshots', async () => {
  let w = await fresh()
  const { identity } = await joinAs(w, 'analyst')
  for (const cmd of ['approve', 'decide', 'export', 'outcome', 'invite', 'toggle'])
    await assert.rejects(() => action(w, cmd, {}, identity), errorStatus(403))
  await assert.rejects(() => action(w, 'note', { record: note }, identity), /authorized/i)
  const csv = [
    'product,text,date,kind,externalId',
    'Creator,I ran out of credits fixing the last line. Contact user@example.org,' + date(-1) + ',review,c1',
    'Creator,Export failed twice,' + date(-1) + ',review,c2',
    'Creator,private@example.org,bad-date,review,c3',
  ].join('\n')
  const first = await action(w, 'csv', { csv, consent: true }, identity)
  assert.equal(first.run?.status, 'partial')
  assert.equal(first.run?.accepted, 2)
  assert.equal(first.run?.errors.length, 1)
  assert.doesNotMatch(JSON.stringify(first), /@example.org/)
  w = first.data.workspace
  const before = w.evidence.find((e) => e.externalId === 'c2')!
  const replay = await action(w, 'csv', { csv, consent: true }, identity)
  assert.equal(replay.run?.duplicates, 2)
  assert.equal(replay.data.workspace.evidence.length, 2)
  const next = await action(
    replay.data.workspace,
    'csv',
    { csv: csv.replace('Export failed twice', 'My captions exported correctly.'), consent: true },
    identity,
  )
  assert.equal(next.run?.updated, 1)
  const edit = next.data.workspace.evidence.find((e) => e.externalId === 'c2')!
  assert.equal(edit.id, before.id)
  assert.equal(edit.revision, before.revision + 1)
  assert.equal(edit.expiresAt, before.expiresAt)
})

test('approval is revision-bound, exports require rights, decision history is invalidated on edit and removal', async () => {
  let w = await add(await fresh())
  const { identity: r } = await joinAs(w, 'reviewer')
  assert.ok(w.analysis?.findings.length)
  await assert.rejects(() => action(w, 'export', {}, r), /approve/i)
  w = (await action(w, 'approve', {}, r)).data.workspace
  await assert.rejects(() => action(w, 'export', {}, r), errorStatus(403))
  w = (await action(w, 'policy', policy)).data.workspace
  assert.equal(w.approved, undefined)
  w = (await action(w, 'approve', {}, r)).data.workspace
  assert.match((await action(w, 'export', {}, r)).markdown ?? '', /Private report/)
  const testPlan = {
    actionTaken: 'test',
    owner: r.name,
    due: date(5),
    baseline: '2 of 5',
    findingId: w.analysis!.findings[0].id,
  }
  for (const actionTaken of ['dismiss', 'hold'])
    await assert.rejects(() => action(w, 'decide', { ...testPlan, actionTaken, notes: '   ' }, r), /reason/i)
  w = (await action(w, 'decide', testPlan, r)).data.workspace
  const id = w.decisions[0].id
  assert.equal(w.decisions[0].status, 'planned')
  await assert.rejects(() => action(w, 'outcome', { id, result: 'Too soon' }, r), /start/i)
  w = (await action(w, 'ship', { id }, r)).data.workspace
  assert.ok(w.decisions[0].shippedAt)
  await assert.rejects(
    () => action(w, 'outcome', { id, result: 'Invalid ratio', numerator: 8, denominator: 7 }, r),
    /counts/i,
  )
  await assert.rejects(() => action(w, 'outcome', { id, result: 'Done', followUp: '  ' }, r), /next step/i)
  for (const numerator of [2, 3]) {
    w = (
      await action(
        w,
        'outcome',
        { id, result: 'Made a correction', numerator, denominator: 5, followUp: 'Recruit another group' },
        r,
      )
    ).data.workspace
  }
  assert.equal(w.decisions[0].status, 'reviewed')
  assert.equal(w.decisions[0].reviews?.length, 2)
  const eid = w.evidence[0].id
  w = (
    await action(w, 'edit', {
      id: eid,
      consent: true,
      record: { ...note, text: 'I ran out of credits correcting the narrator.' },
    })
  ).data.workspace
  assert.equal(w.approved, undefined)
  assert.equal(w.decisions[0].status, 'invalidated')
  assert.equal(w.decisions[0].reviews, undefined)
  assert.doesNotMatch(JSON.stringify(w), /Made a correction/)
  w = (await action(w, 'decide', { ...testPlan, findingId: w.analysis!.findings[0].id }, r)).data.workspace
  w = (await action(w, 'delete', { id: eid })).data.workspace
  assert.equal(w.evidence.length, 0)
  assert.equal(w.analysis, undefined)
  assert.equal(w.decisions[0].status, 'invalidated')
  assert.equal(w.decisions[0].evidenceIds.length, 0)
})

test('publisher feeds, signed rights, workspace binding and pause gates are enforced offline', async () => {
  let w = await fresh()
  w = (
    await action(w, 'product', {
      product: { ...w.product, competitors: [{ name: 'Other', job: 'Edit captions' }] },
    })
  ).data.workspace
  const cfg = {
    ...policy,
    provider: 'apple',
    product: 'Other',
    configKey: 'ISOLATED_TEST_APPLE',
    complete: true,
  }
  await assert.rejects(() => action(w, 'source', cfg), /own app/i)
  await assert.rejects(() => action(w, 'source', { ...cfg, authorized: false }))
  await assert.rejects(() => action(w, 'source', { ...cfg, product: 'Creator', expires: date(-1) }))
  await assert.rejects(() => action(w, 'source', { ...cfg, provider: 'maps' }))
  Object.assign(process.env, {
    ISOLATED_TEST_APPLE_WORKSPACE: 'elsewhere',
    ISOLATED_TEST_APPLE_PROVIDER: 'apple',
    ISOLATED_TEST_APPLE_ISSUER_ID: 'test',
    ISOLATED_TEST_APPLE_APP_ID: '123',
    ISOLATED_TEST_APPLE_PRIVATE_KEY: 'fixture',
    ISOLATED_TEST_APPLE_KEY_ID: 'sample',
  })
  w = (await action(w, 'source', { ...cfg, product: 'Creator' })).data.workspace
  const source = w.sources.find((s) => s.provider === 'apple')!
  assert.equal(source.enabled, false)
  assert.equal(w.configStatus[source.id], false)
  await assert.rejects(() => action(w, 'toggle', { id: source.id }), /binding/i)
  await assert.rejects(() => action(w, 'sync', { id: source.id }), /inactive/i)
  process.env.ISOLATED_TEST_APPLE_WORKSPACE = w.id
  w = (await action(w, 'toggle', { id: source.id })).data.workspace
  assert.equal(w.configStatus[source.id], true)
  delete process.env.ISOLATED_TEST_APPLE_PRIVATE_KEY
  assert.equal(await checkWorkspace(w.id), true)
  w = (await snapshot(owner, w.id)).workspace
  assert.equal(w.sources.find((s) => s.id === source.id)?.enabled, false)
  assert.equal(await checkWorkspace(w.id), false)
  w = await add(w)
  w = (await action(w, 'toggle', { id: 'manual' })).data.workspace
  assert.equal(w.analysis?.observations.length ?? 0, 0)
  await assert.rejects(() => add(w), /paused/i)
  w = (await action(w, 'disconnect', { id: 'manual' })).data.workspace
  assert.equal(w.evidence.length, 0)
})

test('expired evidence is removed before reads and expired sources before scheduled jobs', async () => {
  let w = await add(await fresh())
  const old = await get(w.id)
  old.evidence[0].expiresAt = iso(-1)
  await commit(old)
  w = (await snapshot(owner, w.id)).workspace
  assert.equal(w.evidence.length, 0)
  assert.equal(w.analysis, undefined)
  w = await add(w)
  const expired = await get(w.id)
  expired.sources[0].expires = date(-1)
  await commit(expired)
  const run = await tick()
  assert.ok(run.updated >= 1)
  const after = await get(w.id)
  assert.equal(after.sources[0].enabled, false)
  assert.equal(after.evidence.length, 0)
  assert.equal(after.analysis, undefined)
  assert.equal(await checkWorkspace(w.id), false)
})

test('Monday draft runs once on private evidence and leaves examples alone', async (t) => {
  const w = await add(await fresh())
  const nextMonday = new Date()
  nextMonday.setUTCHours(7, 0, 0, 0)
  nextMonday.setUTCDate(nextMonday.getUTCDate() + ((8 - nextMonday.getUTCDay()) % 7 || 7))
  t.mock.timers.enable({ apis: ['Date'], now: nextMonday.getTime() })
  assert.equal(await checkWorkspace(w.id), true)
  const run = await get(w.id)
  assert.equal(run.lastMonday, date())
  assert.equal(run.revision, w.revision + 1)
  assert.ok(run.analysis?.findings.length)
  assert.equal(await checkWorkspace(w.id), false)
  assert.equal(await checkWorkspace('demo-vidlash'), false)
  t.mock.timers.tick(7 * day)
  assert.equal(await checkWorkspace(w.id), true)
})

test('manual observations must belong to the tracked product and rival reports remain self-reported', async () => {
  let w = await fresh()
  w = (
    await action(w, 'product', {
      product: { ...w.product, competitors: [{ name: 'Other', job: 'Edit voice' }] },
    })
  ).data.workspace
  const event = { ...note, kind: 'event', numerator: 4, denominator: 10, product: 'Other' }
  await assert.rejects(() => action(w, 'note', { record: event, consent: true }), errorStatus(400))
  await assert.rejects(
    () => action(w, 'note', { record: { ...note, product: 'Missing' }, consent: true }),
    errorStatus(400),
  )
  w = await add(w)
  await assert.rejects(
    () => action(w, 'edit', { id: w.evidence[0].id, record: event, consent: true }),
    errorStatus(400),
  )
  const csv = [
    'product,text,date,kind,externalId,numerator,denominator',
    'Creator,Bad date,yesterday,review,ignored,,',
    'Other,People left the checkout,' + date(-2) + ',event,invalid,3,4',
    'Unknown,Product mistake,' + date(-2) + ',survey,wrong,,',
    'Other,I liked the voice,' + date(-1) + ',interview,ok,,',
    'Creator,People left the checkout,' + date(-2) + ',event,own,1,5',
  ].join('\n')
  const batch = await action(w, 'csv', { csv, consent: true })
  assert.equal(batch.run?.status, 'partial')
  assert.equal(batch.run?.errors.length, 3)
  assert.match(batch.run!.errors[0], /^Row 2:/)
  assert.match(batch.run!.errors[1], /^Row 3 requires/)
  assert.match(batch.run!.errors[2], /^Row 4 needs/)
  assert.equal(batch.run?.accepted, 2)
  assert.deepEqual(batch.data.workspace.evidence.map((e) => e.externalId).sort(), ['n1', 'ok', 'own'])
})

test('a private workspace survives a database shutdown and local key reload', async () => {
  const w = await add(await fresh())
  const invited = await joinAs(w, 'analyst')
  await (await db()).close()
  const user = await authenticate(req, invited.token)
  const reopened = (await snapshot(user)).workspace
  assert.equal(reopened.id, w.id)
  assert.equal(reopened.evidence[0].text, note.text)
  assert.deepEqual(reopened.analysis, w.analysis)
})

test('explicit owner sign-in and key rotation disable automatic access and previous cookies', async () => {
  const { randomBytes } = await import('node:crypto')
  const key = randomBytes(36).toString('base64url')
  const local = await session(owner)
  try {
    process.env.HELION_OWNER_KEY = key
    await assert.rejects(() => login(req), errorStatus(401))
    await assert.rejects(() => authenticate(req, local), errorStatus(401))
    await assert.rejects(() => login(req, 'invalid'), errorStatus(401))
    const signed = await session(await login(req, key))
    assert.equal((await authenticate(req, signed)).role, 'owner')
    process.env.HELION_OWNER_KEY = randomBytes(36).toString('base64url')
    await assert.rejects(() => authenticate(req, signed), errorStatus(401))
    delete process.env.HELION_OWNER_KEY
    process.env.HELION_DATABASE_URL = 'unused'
    await assert.rejects(() => login(req), errorStatus(401))
    process.env.HELION_LOCAL = '0'
    assert.throws(() => checkRequest(req), errorStatus(503))
    process.env.HELION_OWNER_KEY = key
    process.env.HELION_ORIGIN = 'http://studio.example'
    assert.throws(() => checkRequest(req), errorStatus(503))
    process.env.HELION_ORIGIN = 'https://studio.example'
    checkRequest(new Request('https://studio.example', { headers: { origin: 'https://studio.example' } }))
    process.env.STUDIO_WEB_ORIGIN = 'https://app.example'
    const alternate = (target: string, origin: string) => new Request(target, { headers: { origin } })
    checkRequest(alternate('https://app.example/api/studio', 'https://app.example'))
    checkRequest(alternate('https://app.siftwake.org/api/auth', 'https://app.siftwake.org'))
    assert.throws(
      () => checkRequest(alternate('https://app.siftwake.org.example/api/auth', 'https://app.siftwake.org')),
      errorStatus(403),
    )
    assert.throws(
      () => checkRequest(alternate('https://studio.example', 'https://app.example')),
      errorStatus(403),
    )
    assert.throws(
      () => checkRequest(alternate('https://app.example', 'https://elsewhere.example')),
      errorStatus(403),
    )
  } finally {
    delete process.env.HELION_DATABASE_URL
    delete process.env.HELION_OWNER_KEY
    delete process.env.HELION_ORIGIN
    delete process.env.STUDIO_WEB_ORIGIN
    process.env.HELION_LOCAL = '1'
  }
})

test('feed observation dates and prior policy limits bound retention on edits and renewals', async () => {
  const { ingest } = await import('../lib/server/research')
  const w = await get((await fresh()).id)
  const s = { ...w.sources[0], provider: 'licensed' as const, id: 'feed', retentionDays: 30 }
  const older = { ...note, kind: 'review' as const, date: iso(-27) }
  ingest(w, s, [older])
  assert.equal(w.evidence[0].expiresAt, new Date(Date.parse(older.date) + 30 * day).toISOString())
  const previous = w.evidence[0].expiresAt
  s.retentionDays = 90
  ingest(w, s, [{ ...older, date: iso(), text: 'I fixed a mistake in the voice.' }])
  assert.equal(w.evidence[0].expiresAt, previous)
  s.retentionDays = 5
  const removed = ingest(w, s, [older])
  assert.equal(removed.deleted, 1)
  assert.equal(w.evidence.length, 0)
  ingest(w, s, [older])
  assert.equal(w.evidence.length, 0)
})

test('portfolio separates sample and private work, suppresses expired conclusions and scopes access', async () => {
  let w = await add(await fresh())
  const invited = await joinAs(w, 'reviewer')
  w = (
    await action(w, 'decide', {
      actionTaken: 'test',
      owner: 'Studio',
      due: date(5),
      findingId: w.analysis!.findings[0].id,
    })
  ).data.workspace
  const lookup = async () => (await snapshot(owner)).workspaces.find((row) => row.id === w.id)!
  const current = await lookup()
  assert.equal(current.demo, false)
  assert.equal(current.overview?.evidence, 1)
  assert.equal(current.overview?.planned, 1)
  assert.equal(current.overview?.top, 'Test · Correction costs')
  const scoped = await snapshot(invited.identity)
  assert.equal(scoped.workspaces.length, 1)
  assert.equal(scoped.workspaces[0].overview, undefined)
  await action(w, 'ship', { id: w.decisions[0].id })
  const state = await get(w.id)
  state.decisions[0].shippedAt = iso(-8)
  await commit(state)
  assert.equal((await lookup()).overview?.followUps, 1)
  state.evidence[0].expiresAt = iso(-1)
  await commit(state)
  const hidden = (await lookup()).overview!
  assert.equal(hidden.evidence, 0)
  assert.equal(hidden.needsRefresh, true)
  assert.equal(hidden.top, undefined)
  assert.equal(hidden.followUps, 0)
})

test('an agreement renewal cannot claim a longer backfilled history or remove a referenced competitor', async () => {
  let w = await fresh()
  const product = w.product
  w = (
    await action(w, 'product', { product: { ...product, competitors: [{ name: 'Other', job: 'Editing' }] } })
  ).data.workspace
  w = (await action(w, 'note', { record: { ...note, product: 'Other' }, consent: true })).data.workspace
  await assert.rejects(() => action(w, 'product', { product }), /evidence/i)
  assert.ok(w.sources[0].since)
  const expiry = w.evidence[0].expiresAt
  w = (await action(w, 'policy', { ...policy, retentionDays: 100, expires: date(366) })).data.workspace
  assert.equal(w.sources[0].since, undefined)
  assert.equal(w.evidence[0].expiresAt, expiry)
})

test('manual classification requires an authorized editor, survives a version change and expires with the record', async () => {
  const base = await fresh()
  const record = {
    ...note,
    language: 'es',
    text: 'No puedo iniciar sesión después de restablecer mi contraseña.',
  }
  const saved = await action(base, 'note', { record, consent: true })
  let w = saved.data.workspace
  const id = w.evidence[0].id
  assert.equal(saved.savedId, id)
  assert.equal(w.analysis?.observations[0].sentiment, 'review')
  const { identity: analyst } = await joinAs(w, 'analyst')
  const { identity: reviewer } = await joinAs(w, 'reviewer')
  const label = { id, sentiment: 'negative', theme: 'Account access' }
  await assert.rejects(() => action(w, 'classify', label, reviewer), errorStatus(403))
  await assert.rejects(() => action(w, 'classify', { ...label, theme: 'Forged' }), /available topic/)
  await assert.rejects(() => action(w, 'classify', { ...label, sentiment: 'malformed' }))
  await assert.rejects(
    () => action(w, 'note', { record: { ...record, classification: label }, consent: true }),
    /Unexpected/,
  )
  w = (await action(w, 'classify', label, analyst)).data.workspace
  const classification = w.evidence[0].classification
  assert.equal(classification?.by, analyst.name)
  assert.equal(w.analysis?.observations[0].sentiment, 'negative')
  assert.equal(w.analysis?.findings[0].theme, 'Account access')
  w = (await action(w, 'analyze')).data.workspace
  assert.deepEqual(w.evidence[0].classification, classification)
  assert.equal(w.analysis?.observations[0].sentiment, 'negative')
  w = (await action(w, 'toggle', { id: 'manual' })).data.workspace
  assert.equal(w.analysis?.findings.length, 0)
  await assert.rejects(() => action(w, 'classify', label), /paused/)
  w = (await action(w, 'toggle', { id: 'manual' })).data.workspace
  const version = { ...record, version: '1.0.1' }
  w = (await action(w, 'edit', { id, record: version, consent: true })).data.workspace
  assert.deepEqual(w.evidence[0].classification, classification)
  w = (await action(w, 'note', { record: version, consent: true })).data.workspace
  assert.deepEqual(w.evidence[0].classification, classification)
  w = (
    await action(w, 'edit', { id, record: { ...version, text: 'Ya puedo iniciar sesión.' }, consent: true })
  ).data.workspace
  assert.equal(w.evidence[0].classification, undefined)
  assert.equal(w.analysis?.observations[0].sentiment, 'review')
  w = (await action(w, 'classify', { ...label, sentiment: 'positive' })).data.workspace
  w = (await action(w, 'delete', { id })).data.workspace
  assert.equal(w.evidence.length, 0)
  assert.equal(w.analysis, undefined)
})

test('only a private owner can enable watchlisted GNOME topics, with no export or coverage escalation', async () => {
  const { gnomePolicy } = await import('../lib/gnome')
  let w = (
    await execute(owner, { action: 'create', name: 'GIMP', country: 'US', question: 'Why do exports fail?' })
  ).data.workspace
  const payload = {
    name: 'GIMP topics',
    provider: 'gnome',
    configKey: 'GNOME_GIMP',
    authorized: true,
    product: 'GIMP',
    retentionDays: 180,
    expires: date(180),
    policy: gnomePolicy,
    complete: false,
    exportAllowed: false,
  }
  const sample = (await snapshot(owner, 'demo-vidlash')).workspace
  await assert.rejects(action(sample, 'source', payload), /private workspace/)
  await assert.rejects(
    action(w, 'source', payload, { ...owner, role: 'analyst', scope: w.id }),
    errorStatus(403),
  )
  for (const override of [
    { complete: true },
    { retentionDays: 181 },
    { exportAllowed: true },
    { policy: 'Changed' },
    { configKey: 'GNOME_SHOTWELL' },
  ])
    await assert.rejects(action(w, 'source', { ...payload, ...override }), /supported GNOME/)
  w = (await action(w, 'source', payload)).data.workspace
  const s = w.sources.find((s) => s.provider === 'gnome')!
  assert(s.enabled && !s.complete && !s.exportAllowed && w.configStatus[s.id])
  await assert.rejects(action(w, 'source', payload), /already has/)
  await assert.rejects(action(w, 'policy', { ...payload, id: s.id, exportAllowed: true }), /supported GNOME/)
  assert.equal(
    (await snapshot(owner, w.id)).workspace.sources.find((saved) => saved.id === s.id)?.exportAllowed,
    false,
  )
  assert.equal((await snapshot(owner, sample.id)).workspace.evidence.length, sample.evidence.length)
})

test('supplier IDs survive independent withdrawal and editing of identical reviews', async () => {
  const { ingest } = await import('../lib/server/research')
  const reviews = ['a', 'b'].map((externalId) => ({ ...note, kind: 'review' as const, externalId }))
  for (const withdrawn of reviews) {
    const w = await get((await fresh()).id)
    const source = { ...w.sources[0], provider: 'licensed' as const, id: 'feed' }
    assert.equal(ingest(w, source, reviews).accepted, 2)
    assert.equal(ingest(w, source, reviews).duplicates, 2)
    const survivor = w.evidence.find((e) => e.externalId !== withdrawn.externalId)!
    assert.equal(ingest(w, source, [], [], [withdrawn.externalId]).deleted, 1)
    assert.deepEqual(w.evidence, [survivor])
    const revised = { ...reviews[0], externalId: survivor.externalId, text: 'Updated review' }
    assert.equal(ingest(w, source, [revised]).updated, 1)
    assert.equal(w.evidence[0].id, survivor.id)
    assert.equal(w.evidence[0].expiresAt, survivor.expiresAt)
    assert.equal(w.evidence[0].text, revised.text)
  }
  const w = await get((await fresh()).id)
  assert.equal(ingest(w, w.sources[0], reviews).duplicates, 1)
})
