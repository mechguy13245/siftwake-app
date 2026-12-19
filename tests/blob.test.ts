import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createBlobStore } from '../lib/server/blob'
import { db, get, list, insert, commit, lease, Problem } from '../lib/server/db'
import { localAccess, authenticate, login, members, invite, revoke, session } from '../lib/server/auth'
import { blank, vidlash } from '../lib/server/example'
import { snapshot } from '../lib/server/studio'

const key = randomBytes(32)
const rejected = (status: number) => (e: unknown) => e instanceof Problem && e.status === status
function memory() {
  let item: { bytes: Buffer; etag: string } | null = null
  let version = 0
  return {
    async read() {
      return item
    },
    async write(bytes: Buffer, etag?: string) {
      if (etag !== item?.etag) return false
      item = { bytes, etag: String(++version) }
      return true
    },
  }
}

test('private blob mode rejects previews, invalid keys and local bypass', async () => {
  Object.assign(process.env, {
    VERCEL_ENV: 'preview',
    HELION_LOCAL: '1',
    HELION_STORAGE: 'blob',
    HELION_DATABASE_URL: '',
    HELION_OWNER_KEY: '',
    BLOB_READ_WRITE_TOKEN: 'offline-test-only',
    HELION_DATA_KEY: key.toString('base64'),
  })
  delete process.env.VERCEL
  assert(!localAccess(new Request('http://localhost', { headers: { host: 'localhost' } })))
  await assert.rejects(db(), rejected(503))
  process.env.VERCEL_ENV = 'production'
  process.env.HELION_DATA_KEY = 'wrong'
  await assert.rejects(db(), rejected(503))
})

test('private blob persists scopes, approvals, leases, membership expiry and revocation across cold starts', async (t) => {
  Object.assign(process.env, {
    VERCEL_ENV: 'production',
    HELION_LOCAL: '',
    HELION_STORAGE: 'blob',
    HELION_DATABASE_URL: '',
    HELION_OWNER_KEY: randomBytes(32).toString('hex'),
    BLOB_READ_WRITE_TOKEN: 'offline-test-only',
    HELION_DATA_KEY: key.toString('base64'),
  })
  const io = memory()
  const open = async () => {
    const connection = await db()
    assert.ok(connection.blob)
    return (connection.blob = createBlobStore(connection.key, io))
  }
  await open()
  t.after(async () => {
    await (await db()).close()
  })
  const first = blank('private-a', vidlash())
  const second = blank('private-b', vidlash())
  await Promise.all([insert(first), insert(second)])
  assert.equal((await list()).length, 2)
  const stale = await get(first.id)
  first.approved = { by: 'Example reviewer', at: new Date().toISOString() }
  await lease(first.id, async () => {
    await assert.rejects(
      lease(first.id, async () => {}),
      rejected(409),
    )
    await commit(first)
  })
  await assert.rejects(commit(stale), rejected(409))
  const req = new Request('https://example.com')
  const access = await invite(first.id, { name: 'Example reviewer', role: 'reviewer' })
  const user = await login(req, access)
  const token = await session(user)
  const saved = (await io.read())!
  for (const value of ['Example reviewer', first.id, 'VidLash', access]) assert(!saved.bytes.includes(value))
  assert.deepEqual(Object.keys((await members(first.id))[0]).sort(), ['expires', 'id', 'name', 'role'])
  await (await db()).close()
  const reopened = await open()
  const scoped = await authenticate(req, token)
  assert.deepEqual(
    (await snapshot(scoped)).workspaces.map((w) => w.id),
    [first.id],
  )
  assert.equal((await get(first.id)).approved?.by, 'Example reviewer')
  await assert.rejects(snapshot(scoped, second.id), rejected(403))
  await revoke(second.id, user.memberId!)
  assert.equal((await authenticate(req, token)).scope, first.id)
  await revoke(first.id, user.memberId!)
  await assert.rejects(authenticate(req, token), rejected(401))
  const analyst = await invite(second.id, { name: 'Tester', role: 'analyst' })
  await reopened.update((doc) => {
    doc.members[0].expires = '2000-01-01T00:00:00Z'
    return true
  })
  await assert.rejects(login(req, analyst), rejected(401))
  assert.deepEqual(await members(second.id), [])
  await assert.rejects(
    lease(first.id, async () => {
      throw Error('test error')
    }),
    /test error/,
  )
  assert.equal((await reopened.read()).leases.length, 0)
})

test('encrypted blob fails closed on tampering, key mismatch, and repeated version conflicts', async () => {
  const io = memory()
  const store = createBlobStore(key, io)
  await store.update((doc) => {
    doc.workspaces.push(blank('one', vidlash()))
    return true
  })
  await assert.rejects(createBlobStore(randomBytes(32), io).read())
  const entry = (await io.read())!
  entry.bytes[16] ^= 1
  await assert.rejects(store.update(() => true))
  assert.equal((await io.read())!.etag, entry.etag)
  let attempts = 0
  const locked = createBlobStore(key, {
    read: async () => null,
    write: async () => {
      attempts++
      return false
    },
  })
  await assert.rejects(
    locked.update(() => true),
    rejected(409),
  )
  assert.equal(attempts, 4)
})
