import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { Identity } from '../lib/server/auth'
import type { Workspace } from '../lib/types'

// Both storage modes run entirely in isolated, disposable fixtures.
for (const name of [
  'HELION_DATABASE_URL',
  'HELION_METRICS_URL',
  'HELION_METRICS_CA_BASE64',
  'HELION_OWNER_KEY',
  'HELION_STORAGE',
  'HELION_DATA_KEY',
  'VERCEL',
  'VERCEL_ENV',
])
  delete process.env[name]

const { db, insert, get, list, commit, Problem } = await import('../lib/server/db')
const { createBlobStore } = await import('../lib/server/blob')
const { execute, snapshot } = await import('../lib/server/studio')
const { authenticate, login, session } = await import('../lib/server/auth')
const { blank, date, iso } = await import('../lib/server/example')
const { tick } = await import('../lib/server/scheduler')

const rejected = (status: number) => (error: unknown) => error instanceof Problem && error.status === status
const accountA: Identity = {
  name: 'Account A',
  role: 'owner',
  local: false,
  accountId: 'a1000000-0000-4000-8000-000000000001',
}
const accountB: Identity = {
  name: 'Account B',
  role: 'owner',
  local: false,
  accountId: 'b2000000-0000-4000-8000-000000000002',
}
const legacy: Identity = { name: 'Studio owner', role: 'owner', local: false }
const request = new Request('https://studio.example')
const product = (name = 'Personal product') => ({
  name,
  country: 'US',
  question: 'Why do customers abandon their first project?',
  due: date(7),
  options: '',
  competitors: [],
})
const act = (user: Identity, workspace: Workspace, action: string, values: Record<string, unknown> = {}) =>
  execute(user, { workspace: workspace.id, revision: workspace.revision, action, ...values })

for (const storage of ['pglite', 'blob'] as const) {
  test(`${storage}: accounts and legacy invitations remain isolated`, async (t) => {
    const directory = await mkdtemp(join(tmpdir(), 'siftwake-accounts-'))
    process.env.HELION_DATA_DIR = directory
    process.env.HELION_LOCAL = storage === 'pglite' ? '1' : ''
    if (storage === 'blob') {
      Object.assign(process.env, {
        HELION_STORAGE: 'blob',
        VERCEL_ENV: 'production',
        HELION_DATA_KEY: randomBytes(32).toString('base64'),
        BLOB_READ_WRITE_TOKEN: 'offline-test-only',
      })
    } else {
      delete process.env.HELION_STORAGE
      delete process.env.VERCEL_ENV
      delete process.env.HELION_DATA_KEY
    }
    const connection = await db()
    let writes = 0
    if (storage === 'blob') {
      let saved: { bytes: Buffer; etag: string } | null = null
      let version = 0
      connection.blob = createBlobStore(connection.key, {
        read: async () => saved,
        write: async (bytes, etag) => {
          writes++
          if (etag !== saved?.etag) return false
          saved = { bytes, etag: String(++version) }
          return true
        },
      })
    } else {
      const sql = connection.sql
      connection.sql = async (text, args) => {
        if (/^\s*(?:INSERT|UPDATE|DELETE|CREATE|DROP|ALTER)\b/i.test(text)) writes++
        return sql(text, args)
      }
    }
    t.after(async () => {
      await connection.close()
      await rm(directory, { recursive: true, force: true })
    })
    // Blank legacy fixtures avoid inference and prove existing research is not inherited.
    const legacyIds = ['demo-vidlash', 'studio-vidlash', 'demo-gateleaf']
    for (const id of legacyIds) await insert(blank(id, product('Existing studio product')))
    let first: Workspace
    let second: Workspace
    let additional: Workspace

    await t.test('concurrent first sign-ins create one empty, private workspace per account', async () => {
      const results = await Promise.all(Array.from({ length: 8 }, () => snapshot(accountA)))
      first = results[0].workspace
      assert.equal(first.id, 'account-' + accountA.accountId)
      assert.equal(first.setupRequired, true)
      assert.equal(first.demo, false)
      assert.equal(first.product.name, 'My research')
      assert.equal(first.product.country, '')
      assert.equal(first.product.question, '')
      assert.deepEqual(first.product.competitors, [])
      assert.deepEqual(first.evidence, [])
      assert.equal(first.analysis, undefined)
      assert.equal(first.approved, undefined)
      for (const result of results) {
        assert.equal(result.workspace.id, first.id)
        assert.deepEqual(
          result.workspaces.map((workspace) => workspace.id),
          [first.id],
        )
        assert.equal('accountId' in result.workspace, false)
        assert.equal('accountId' in result.user, false)
      }
      assert.equal((await list()).filter((workspace) => workspace.accountId === accountA.accountId).length, 1)
      second = (await snapshot(accountB)).workspace
      assert.notEqual(second.id, first.id)
      assert.deepEqual(
        (await snapshot(accountB)).workspaces.map((workspace) => workspace.id),
        [second.id],
      )
      assert.equal((await get(second.id)).accountId, accountB.accountId)
      assert.equal(
        (await snapshot({ ...accountA, accountId: accountA.accountId!.toUpperCase() })).workspace.id,
        first.id,
      )
      assert.deepEqual(
        (await snapshot(legacy)).workspaces.map((workspace) => workspace.id).sort(),
        legacyIds.sort(),
      )
    })

    await t.test(
      'setup is required before research and cannot be reset by login or client ownership fields',
      async () => {
        const before = await get(first.id)
        for (const action of ['note', 'csv', 'source', 'sync', 'analyze', 'approve', 'export']) {
          await assert.rejects(
            act(accountA, first, action),
            /^Error: Set up customer research first: add the market and research question in Customer evidence\.$/,
          )
        }
        assert.deepEqual(await get(first.id), before)
        await assert.rejects(act(accountA, first, 'product', { product: { ...product(), country: '' } }))
        assert.equal((await get(first.id)).setupRequired, true)
        first = (
          await act(accountA, first, 'product', {
            product: { ...product(), accountId: accountB.accountId },
            accountId: accountB.accountId,
          })
        ).data.workspace
        assert.equal(first.setupRequired, undefined)
        assert.equal(first.product.name, 'Personal product')
        assert.equal((await get(first.id)).accountId, accountA.accountId)
        assert.equal('accountId' in first.product, false)
        const saved = await get(first.id)
        await Promise.all(Array.from({ length: 5 }, () => snapshot(accountA)))
        assert.deepEqual(await get(first.id), saved)
        additional = (
          await execute(accountA, {
            action: 'create',
            name: 'Another product',
            country: 'IN',
            question: 'What prevents a successful first launch?',
            accountId: accountB.accountId,
          })
        ).data.workspace
        assert.equal((await get(additional.id)).accountId, accountA.accountId)
        assert.equal(additional.setupRequired, undefined)
        assert.equal('accountId' in additional, false)
        assert.deepEqual(
          (await snapshot(accountA)).workspaces.map((workspace) => workspace.id).sort(),
          [first.id, additional.id].sort(),
        )
        assert.deepEqual(
          (await snapshot(legacy)).workspaces.map((workspace) => workspace.id).sort(),
          legacyIds,
        )
      },
    )

    await t.test(
      'foreign reads, mutations, invitations and exports never lease, purge or write storage',
      async () => {
        const expired = await get(second.id)
        expired.evidence.push({
          id: 'expired-private-evidence',
          sourceId: 'manual',
          revision: 1,
          text: 'Private account B research must never reach account A.',
          product: expired.product.name,
          kind: 'interview',
          date: date(-100),
          importedAt: iso(-100),
          expiresAt: iso(-1),
        })
        await commit(expired)
        const saved = await list()
        const priorWrites = writes
        for (const [user, targets] of [
          [accountA, [second.id, ...legacyIds, 'missing-workspace']],
          [accountB, [first.id, additional.id, ...legacyIds]],
          [legacy, [first.id, second.id, additional.id]],
        ] as const) {
          for (const id of targets) {
            await assert.rejects(snapshot(user, id), rejected(403))
            await assert.rejects(execute(user, { action: 'select', id }), rejected(403))
            for (const action of [
              'product',
              'note',
              'csv',
              'edit',
              'delete',
              'source',
              'policy',
              'toggle',
              'disconnect',
              'sync',
              'classify',
              'analyze',
              'approve',
              'export',
              'invite',
              'revoke',
              'decide',
              'correctDecision',
              'ship',
              'checkin',
              'outcome',
            ]) {
              await assert.rejects(execute(user, { workspace: id, revision: 1, action }), rejected(403))
            }
          }
        }
        assert.equal(
          writes,
          priorWrites,
          'denied requests must not write leases, retention updates or memberships',
        )
        assert.deepEqual(await list(), saved)
        assert.equal((await get(second.id)).evidence.length, 1)
        const maintenance = await tick()
        assert.equal(maintenance.workspaces, saved.length)
        assert.equal(maintenance.updated, 1)
        assert.deepEqual((await get(second.id)).evidence, [])
        assert.equal((await get(second.id)).accountId, accountB.accountId)
      },
    )

    await t.test('invitation keys retain their server-bound workspace and revocation behavior', async () => {
      for (const role of ['analyst', 'reviewer'] as const) {
        first = (await snapshot(accountA, first.id)).workspace
        const invitation = await act(accountA, first, 'invite', { name: 'Invited ' + role, role })
        assert.ok(invitation.key)
        const member = await login(request, invitation.key)
        const token = await session(member)
        const verified = await authenticate(request, token)
        assert.equal(verified.scope, first.id)
        assert.equal(verified.accountId, undefined)
        const view = await snapshot(verified)
        assert.deepEqual(
          view.workspaces.map((workspace) => workspace.id),
          [first.id],
        )
        assert.equal('accountId' in view.workspace, false)
        assert.deepEqual(view.members, [])
        assert.equal('diagnostics' in view, false)
        const priorWrites = writes
        for (const id of [additional.id, second.id, ...legacyIds]) {
          await assert.rejects(snapshot(verified, id), rejected(403))
          await assert.rejects(
            execute(verified, { workspace: id, revision: 1, action: 'export' }),
            rejected(403),
          )
        }
        await assert.rejects(execute(verified, { action: 'create', ...product() }), rejected(403))
        assert.equal(writes, priorWrites)
        if (role === 'analyst') {
          first = (
            await act(verified, view.workspace, 'product', { product: product('Member edited product') })
          ).data.workspace
          assert.equal(first.product.name, 'Member edited product')
          assert.equal((await get(first.id)).accountId, accountA.accountId)
        } else {
          await assert.rejects(
            act(verified, view.workspace, 'product', { product: product() }),
            rejected(403),
          )
        }
        await act(accountA, first, 'revoke', { id: verified.memberId })
        await assert.rejects(authenticate(request, token), rejected(401))
        await assert.rejects(login(request, invitation.key), rejected(401))
      }
      const legacyWorkspace = (await snapshot(legacy, 'studio-vidlash')).workspace
      const invitation = await act(legacy, legacyWorkspace, 'invite', {
        name: 'Existing member',
        role: 'analyst',
      })
      assert.ok(invitation.key)
      const existingMember = await login(request, invitation.key)
      assert.deepEqual(
        (await snapshot(existingMember)).workspaces.map((workspace) => workspace.id),
        ['studio-vidlash'],
      )
      await assert.rejects(snapshot(existingMember, first.id), rejected(403))
    })

    await t.test(
      'malformed identities fail closed and public identities cannot mint legacy sessions',
      async () => {
        const priorWrites = writes
        for (const invalid of ['', 'not-a-uuid', 'owner', 'a1000000-0000-4000-8000-00000000000z']) {
          const identity = { ...accountA, accountId: invalid }
          await assert.rejects(snapshot(identity), rejected(401))
          await assert.rejects(execute(identity, { action: 'create', ...product() }), rejected(401))
          await assert.rejects(session(identity), rejected(403))
        }
        for (const identity of [
          { ...accountA, scope: first.id },
          { ...accountA, role: 'analyst' as const },
        ])
          await assert.rejects(snapshot(identity), rejected(401))
        await assert.rejects(session(accountA), rejected(403))
        assert.equal(writes, priorWrites)
      },
    )

    await t.test('deterministic provisioning never adopts an existing unowned workspace', async () => {
      const collision: Identity = { ...accountA, accountId: 'c3000000-0000-4000-8000-000000000003' }
      const id = 'account-' + collision.accountId
      await insert(blank(id, product('Existing legacy research')))
      const before = await get(id)
      await assert.rejects(snapshot(collision), rejected(403))
      assert.deepEqual(await get(id), before)
      assert.equal((await snapshot(legacy, id)).workspace.product.name, 'Existing legacy research')
    })
  })
}
