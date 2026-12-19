// Smoke-test the packaged route with ephemeral credentials and a throwaway local database.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'node:net'
import { once } from 'node:events'

const host = '127.0.0.1'
const probe = createServer()
probe.listen(0, host)
await once(probe, 'listening')
const { port } = probe.address()
await new Promise((resolve) => probe.close(resolve))
const origin = 'http://' + host + ':' + port
const dir = await mkdtemp(join(tmpdir(), 'helion-session-'))
const key = randomBytes(40).toString('base64url')
const api = async (cookie = '', data, workspace = '') =>
  fetch(origin + '/api/studio' + (workspace ? '?workspace=' + encodeURIComponent(workspace) : ''), {
    method: data ? 'POST' : 'GET',
    headers: { cookie, origin, 'content-type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(22000),
  })
const child = spawn(
  process.execPath,
  ['node_modules/next/dist/bin/next', 'start', '-H', host, '-p', String(port)],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      VERCEL: '',
      HELION_LOCAL: '1',
      HELION_SCHEDULER: 'off',
      SIFTWAKE_AUTH_ENABLED: '',
      SIFTWAKE_EMAIL_AUTH_ENABLED: '',
      SIFTWAKE_SUPABASE_URL: '',
      SIFTWAKE_SUPABASE_PUBLISHABLE_KEY: '',
      HELION_OWNER_KEY: key,
      HELION_DATABASE_URL: '',
      HELION_STORAGE: '',
      HELION_DATA_DIR: dir,
    },
  },
)
const closed = once(child, 'exit')
try {
  let ready = false
  for (let i = 0; i < 100 && child.exitCode === null; i++) {
    const response = await fetch(origin).catch(() => null)
    if (response?.ok) {
      ready = true
      break
    }
    await delay(150)
  }
  assert(ready, 'Temporary production server failed to start.')
  assert.equal((await api()).status, 401)
  assert.equal((await api('', { action: 'local' })).status, 401)
  assert.equal((await api('', { action: 'login', key: 'wrong' })).status, 401)
  const signIn = async (secret) => {
    const r = await api('', { action: 'login', key: secret })
    assert.equal(r.status, 200)
    assert.match(r.headers.get('cache-control'), /no-store/i)
    const cookie = r.headers.get('set-cookie')
    assert(cookie && /HttpOnly/i.test(cookie) && /SameSite=Strict/i.test(cookie))
    return { cookie: cookie.split(';')[0], snapshot: (await r.json()).data }
  }
  const owner = await signIn(key)
  const target = owner.snapshot.workspaces.find((w) => !w.demo).id
  const w = (await (await api(owner.cookie, undefined, target)).json()).workspace
  const write = (action, detail) =>
    api(owner.cookie, { action, workspace: target, revision: w.revision, ...detail })
  const invitation = await (await write('invite', { role: 'reviewer', name: 'Fixture reviewer' })).json()
  const reviewer = await signIn(invitation.key)
  assert.equal(reviewer.snapshot.workspaces.length, 1)
  assert.equal(reviewer.snapshot.workspace.id, target)
  assert.equal((await api(reviewer.cookie, undefined, 'demo-vidlash')).status, 403)
  assert.equal((await write('revoke', { id: invitation.data.members[0].id })).status, 200)
  assert.equal((await api(reviewer.cookie)).status, 401)
  assert.equal((await fetch(origin + '/api/inngest')).status, 404)
  console.log('Verified owner login, scoped access, session revocation and inactive hosted jobs.')
} finally {
  if (child.exitCode === null) child.kill('SIGTERM')
  await closed
  await rm(dir, { recursive: true, force: true })
}
