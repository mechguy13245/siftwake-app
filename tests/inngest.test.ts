import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { NextRequest } from 'next/server'
import { blank, date, iso, vidlash } from '../lib/server/example'
import { db, insert } from '../lib/server/db'
import { createBlobStore } from '../lib/server/blob'
import { checkTarget, dueTargets, maintenanceDue, tick } from '../lib/server/scheduler'

const cron = randomBytes(32).toString('hex')
const origin = 'https://studio.example'
const configure = () => {
  // Never use any external integration in these tests.
  for (const k of Object.keys(process.env)) {
    if (/^(HELION_|INNGEST_|MASTRA_|SUPABASE_|BLOB_|CRON_SECRET)/.test(k)) delete process.env[k]
  }
  Object.assign(process.env, {
    NODE_ENV: 'production',
    VERCEL: '1',
    VERCEL_ENV: 'production',
    HELION_ORIGIN: origin,
    HELION_STORAGE: 'blob',
    HELION_DATA_KEY: randomBytes(32).toString('base64'),
    BLOB_READ_WRITE_TOKEN: 'offline-fixture',
    HELION_SCHEDULER: 'vercel',
    CRON_SECRET: cron,
    INNGEST_SIGNING_KEY: 'signkey-prod-' + randomBytes(32).toString('hex'),
    INNGEST_EVENT_KEY: 'offline-fixture',
  })
}

test('sync-only mode permits an authenticated SDK registration pinned to the canonical URL', async (t) => {
  configure()
  const registrations: Request[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    registrations.push(new Request(url, options))
    return Response.json({ status: 200, message: 'Registered', modified: true })
  })
  const { PUT } = await import('../app/api/inngest/route')
  const sync = async (token = cron) =>
    PUT(
      new NextRequest('https://preview.example/api/inngest?unexpected=1', {
        method: 'PUT',
        headers: { authorization: 'Bearer ' + token },
      }),
    )
  assert.equal((await sync()).status, 404)
  process.env.HELION_INNGEST_SYNC = '1'
  process.env.VERCEL_ENV = 'preview'
  assert.equal((await sync()).status, 404)
  process.env.VERCEL_ENV = 'production'
  assert.equal((await sync('invalid')).status, 401)
  assert.equal(registrations.length, 0)
  const response = await sync()
  assert.equal(response.status, 200)
  assert.equal(registrations.length, 1)
  const r = registrations[0]
  assert.equal(new URL(r.url).origin, 'https://api.inngest.com')
  const body = await r.json()
  assert.equal(body.url, origin + '/api/inngest')
  assert.equal(body.appName, 'helion-intel')
  assert.equal(body.functions.length, 1)
  assert.equal(body.functions[0].id, 'helion-intel-maintain-studio')
  assert.deepEqual(body.functions[0].triggers, [{ cron: '7 * * * *' }])
  const sent = JSON.stringify([Object.fromEntries(r.headers), body])
  assert(!sent.includes(cron))
  assert(!sent.includes(process.env.INNGEST_SIGNING_KEY!))
  assert(!sent.includes(process.env.INNGEST_EVENT_KEY!))
  assert(!sent.includes('preview.example'))
  assert.deepEqual(await dueTargets(), [])
  assert.equal(await checkTarget('unused'), false)
  delete process.env.HELION_INNGEST_SYNC
  process.env.HELION_SCHEDULER = 'inngest'
  assert.equal((await sync('invalid')).status, 401)
  delete process.env.INNGEST_SIGNING_KEY
  assert.equal((await sync()).status, 404)
})

test('idle workspaces take no write leases and Inngest only receives opaque tokens for due work', async (t) => {
  configure()
  process.env.HELION_SCHEDULER = 'inngest'
  const connection = await db()
  t.after(() => connection.close())
  let stored: { bytes: Buffer; etag: string } | null = null
  let reads = 0
  let writes = 0
  connection.blob = createBlobStore(connection.key, {
    async read() {
      reads++
      return stored
    },
    async write(bytes, etag) {
      assert.equal(etag, stored?.etag)
      stored = { bytes, etag: String(++writes) }
      return true
    },
  })
  const w = blank('private-fixture-project', vidlash())
  await insert(w)
  const initial = writes
  assert.equal((await tick()).updated, 0)
  assert.deepEqual(await dueTargets(), [])
  assert.equal(writes, initial)
  const expiring = blank('private-fixture-second', vidlash())
  expiring.sources[0].expires = date(-1)
  await insert(expiring)
  const targets = await dueTargets()
  assert.equal(targets.length, 1)
  assert.match(targets[0], /^[a-f0-9]{64}$/)
  assert(!JSON.stringify(targets).includes(expiring.id))
  assert.equal(await checkTarget('unknown'), false)
  const initialReads = reads
  assert.equal(await checkTarget(targets[0]), true)
  // Only the lease, commit and release need the encrypted document.
  assert.equal(reads - initialReads, 3)
  const final = writes
  assert.deepEqual(await dueTargets(), [])
  assert.equal(await checkTarget(targets[0]), false)
  assert.equal(writes, final)
})

test('scheduled checks honor cooldowns and stop when prior authorization disappears', () => {
  configure()
  process.env.HELION_SCHEDULER = 'inngest'
  const w = blank('fixture', vidlash())
  const s = { ...w.sources[0], id: 'apple', provider: 'apple' as const, configKey: 'HELION_ING_TEST' }
  w.sources.push(s)
  Object.assign(process.env, {
    HELION_ING_TEST_WORKSPACE: w.id,
    HELION_ING_TEST_PROVIDER: 'apple',
    HELION_ING_TEST_APP_ID: '123',
    HELION_ING_TEST_KEY_ID: 'fixture',
    HELION_ING_TEST_PRIVATE_KEY: 'fixture',
    HELION_ING_TEST_ISSUER_ID: 'fixture',
  })
  assert(maintenanceDue(w))
  w.scheduledRuns = { [s.id]: iso(-0.3) }
  assert(!maintenanceDue(w))
  s.lastError = 'Transient failure'
  assert(maintenanceDue(w))
  w.scheduledRuns[s.id] = iso()
  assert(!maintenanceDue(w))
  delete process.env.HELION_ING_TEST_PRIVATE_KEY
  assert(maintenanceDue(w))
})
