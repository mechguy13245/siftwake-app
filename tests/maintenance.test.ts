import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { GET } from '../app/api/maintenance/route'
import { createBlobStore } from '../lib/server/blob'
import { db, get, insert } from '../lib/server/db'
import { blank, day, vidlash } from '../lib/server/example'
import { checkWorkspace } from '../lib/server/scheduler'

test('maintenance rejects previews, missing credentials and untrusted requests before opening storage', async () => {
  const invoke = async (value = '') =>
    (
      await GET(
        new Request('https://studio.example/api/maintenance', {
          headers: { authorization: 'Bearer ' + value },
        }),
      )
    ).status
  const secret = randomBytes(32).toString('hex')
  Object.assign(process.env, { HELION_SCHEDULER: 'vercel', VERCEL_ENV: 'preview', CRON_SECRET: secret })
  assert.equal(await invoke(secret), 404)
  process.env.VERCEL_ENV = 'production'
  assert.equal(await invoke(), 401)
  assert.equal(await invoke(randomBytes(32).toString('hex')), 401)
  delete process.env.CRON_SECRET
  assert.equal(await invoke(secret), 404)
})

test('daily maintenance rotates through due feeds and pauses revoked feeds even at the scan limit', async (t) => {
  Object.assign(process.env, {
    HELION_SCHEDULER: 'vercel',
    VERCEL_ENV: 'production',
    HELION_STORAGE: 'blob',
    HELION_DATABASE_URL: '',
    HELION_DATA_KEY: randomBytes(32).toString('base64'),
    BLOB_READ_WRITE_TOKEN: 'offline-fixture',
  })
  const connection = await db()
  t.after(() => connection.close())
  let stored: { bytes: Buffer; etag: string } | null = null
  connection.blob = createBlobStore(connection.key, {
    async read() {
      return stored
    },
    async write(bytes) {
      stored = { bytes, etag: randomBytes(8).toString('hex') }
      return true
    },
  })
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-01-10T06:00:00Z') })
  const w = blank('daily-rotation', vidlash())
  const ids = Array.from({ length: 8 }, (_, i) => 'feed-' + i)
  for (const [i, id] of [...ids, 'revoked'].entries()) {
    const prefix = 'ROTATION_TEST_' + i
    w.sources.push({ ...w.sources[0], id, product: w.product.name, provider: 'apple', configKey: prefix })
    Object.assign(process.env, {
      [prefix + '_WORKSPACE']: id === 'revoked' ? 'elsewhere' : w.id,
      [prefix + '_PROVIDER']: 'apple',
      [prefix + '_APP_ID']: String(i + 1),
      [prefix + '_ISSUER_ID']: 'fixture',
      [prefix + '_KEY_ID']: 'fixture',
      // Signing fails before any network request. Failed attempts must also yield to older checks.
      [prefix + '_PRIVATE_KEY']: 'invalid fixture',
    })
  }
  await insert(w)
  for (let i = 0; i < 4; i++) {
    assert.equal(await checkWorkspace(w.id), true)
    const after = await get(w.id)
    assert.equal(after.runs.length, (i + 1) * 4)
    const checked = after.runs
      .slice(0, 4)
      .map((r) => r.sourceId)
      .sort()
    assert.deepEqual(checked, i % 2 ? ids.slice(4) : ids.slice(0, 4))
    assert.equal(after.sources.find((s) => s.id === 'revoked')?.enabled, false)
    assert.deepEqual(
      after.sources.map((s) => s.id),
      w.sources.map((s) => s.id),
    )
    t.mock.timers.tick(day)
  }
})
