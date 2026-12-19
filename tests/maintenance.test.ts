import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { GET } from '../app/api/maintenance/route'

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
