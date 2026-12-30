import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createHmac, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import type { Workspace, ResearchRun } from '../types'
import type { BlobStore } from './blob'

type DB = {
  blob?: BlobStore
  close: () => Promise<void>
  sql: (text: string, args?: unknown[]) => Promise<Record<string, unknown>[]>
  key: Buffer
}
const runtime = globalThis as typeof globalThis & { helionDb?: Promise<DB> }

export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}
export function expect(ok: unknown, reason: string, status = 400): asserts ok {
  if (!ok) throw new Problem(reason, status)
}
export function isLocal() {
  return process.env.HELION_LOCAL === '1' && !process.env.VERCEL && process.env.HELION_STORAGE !== 'blob'
}
async function open(): Promise<DB> {
  let close: DB['close']
  let sql: DB['sql']
  let key: Buffer
  if (process.env.HELION_STORAGE === 'blob') {
    const token = process.env.BLOB_READ_WRITE_TOKEN
    key = Buffer.from(process.env.HELION_DATA_KEY || '', 'base64')
    expect(
      process.env.VERCEL_ENV === 'production' &&
        !process.env.HELION_DATABASE_URL &&
        token &&
        key.length === 32,
      'Private production storage is unavailable.',
      503,
    )
    const { privateStorage } = await import('./blob')
    return {
      key,
      blob: privateStorage(key, token),
      sql: async () => {
        throw new Problem('SQL is unavailable in private object storage.', 503)
      },
      close: async () => {
        delete runtime.helionDb
      },
    }
  }
  if (process.env.HELION_DATABASE_URL) {
    const pg = (await import('postgres')).default(process.env.HELION_DATABASE_URL, {
      max: 3,
      prepare: false,
      idle_timeout: 15,
      connect_timeout: 10,
    })
    close = () => pg.end()
    sql = async (text, args = []) => pg.unsafe(text, args as never[])
    key = Buffer.from(process.env.HELION_DATA_KEY || '', 'base64')
    expect(key.length === 32, 'The database needs a valid data encryption key.', 503)
  } else {
    expect(isLocal(), 'Set up hosted storage or run the local workspace.', 503)
    const { PGlite } = await import('@electric-sql/pglite')
    const folder = resolve(process.env.HELION_DATA_DIR || '.data')
    await mkdir(folder, { recursive: true, mode: 0o700 })
    const path = resolve(folder, 'storage.key')
    try {
      await writeFile(path, randomBytes(32), { mode: 0o600, flag: 'wx' })
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    }
    key = await readFile(path)
    const pg = new PGlite(resolve(folder, 'pg'))
    await pg.waitReady
    close = () => pg.close()
    sql = async (text, args = []) => (await pg.query<Record<string, unknown>>(text, args)).rows
  }
  // A workspace is one encrypted aggregate. Its revision guards every evidence-to-decision transition.
  await sql(
    'CREATE TABLE IF NOT EXISTS studio_workspace(id text primary key, rev int not null, payload text not null, created timestamptz default now())',
  )
  await sql('ALTER TABLE studio_workspace ADD COLUMN IF NOT EXISTS maintenance_token text')
  await sql('CREATE UNIQUE INDEX IF NOT EXISTS studio_workspace_token ON studio_workspace(maintenance_token)')
  const missing = await sql('SELECT id FROM studio_workspace WHERE maintenance_token IS NULL')
  if (missing.length) {
    const tokens = missing.map(({ id }) => ({ id, token: maintenanceToken(key, String(id)) }))
    await sql(
      `UPDATE studio_workspace w SET maintenance_token = t.token
       FROM jsonb_to_recordset($1::jsonb) AS t(id text, token text)
       WHERE w.id = t.id AND w.maintenance_token IS NULL`,
      [JSON.stringify(tokens)],
    )
  }
  await sql(
    'CREATE TABLE IF NOT EXISTS studio_member(id text primary key, workspace text not null references studio_workspace(id) on delete cascade, name text not null, role text not null, digest text unique not null, expires timestamptz not null)',
  )
  await sql(
    'CREATE TABLE IF NOT EXISTS studio_lease(id text primary key, token text not null, until_at timestamptz not null)',
  )
  return {
    key,
    sql,
    close: async () => {
      await close()
      delete runtime.helionDb
    },
  }
}
export function db() {
  return (runtime.helionDb ??= open().catch((e) => {
    delete runtime.helionDb
    throw e
  }))
}
export type State = Workspace & {
  // Server-assigned account ownership is part of the encrypted state, never a client field.
  accountId?: string
  discoverySnapshots?: import('../discovery/types').SiteSnapshot[]
  discoveryAttempts?: string[]
  discoveryRuns?: import('../mastra/discovery').DiscoveryDiagnostics[]
  discoveryTargets?: { product: string; url: string }[]
  cursors: Record<string, string>
  researchRuns?: ResearchRun[]
  lastCheck?: string
  lastMonday?: string
  scheduledRuns?: Record<string, string>
}
function seal(key: Buffer, w: State) {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  cipher.setAAD(Buffer.from(w.id + '@' + w.revision))
  return Buffer.concat([
    nonce,
    cipher.update(JSON.stringify(w), 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString('base64')
}
function unpack(key: Buffer, row: Record<string, unknown>): State {
  const bytes = Buffer.from(row.payload as string, 'base64')
  const c = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
  c.setAAD(Buffer.from(row.id + '@' + row.rev))
  c.setAuthTag(bytes.subarray(-16))
  return JSON.parse(Buffer.concat([c.update(bytes.subarray(12, -16)), c.final()]).toString('utf8'))
}
export function maintenanceToken(key: Buffer, id: string) {
  return createHmac('sha256', key).update('helion/maintenance/1/').update(id).digest('hex')
}

export async function exists(id: string) {
  const { sql, blob } = await db()
  if (blob) return (await blob.read()).workspaces.some((w) => w.id === id)
  return (await sql('SELECT id FROM studio_workspace WHERE id=$1', [id])).length > 0
}
export async function list(scope?: string) {
  const { sql, key, blob } = await db()
  if (blob) return (await blob.read()).workspaces.filter((w) => !scope || w.id === scope)
  const rows = await sql(
    'SELECT * FROM studio_workspace ' + (scope ? 'WHERE id=$1 ' : '') + 'ORDER BY created,id',
    scope ? [scope] : [],
  )
  return rows.map((r) => unpack(key, r))
}
export async function get(id: string) {
  const w = (await list(id))[0]
  expect(w, 'Workspace unavailable.', 404)
  return w
}
export async function insert(w: State) {
  const { sql, key, blob } = await db()
  if (blob)
    return blob.update((doc) => {
      if (doc.workspaces.some((x) => x.id === w.id)) return false
      doc.workspaces.push(w)
      return true
    })
  await sql(
    'INSERT INTO studio_workspace(id,rev,payload,maintenance_token) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
    [w.id, w.revision, seal(key, w), maintenanceToken(key, w.id)],
  )
}
export async function commit(w: State) {
  const { sql, key, blob } = await db()
  const prev = w.revision
  if (blob) {
    await blob.update((doc) => {
      const index = doc.workspaces.findIndex((x) => x.id === w.id)
      expect(doc.workspaces[index]?.revision === prev, 'This workspace changed. Refresh and try again.', 409)
      doc.workspaces[index] = { ...w, revision: prev + 1 }
      return true
    })
    w.revision++
    return
  }
  w.revision++
  const r = await sql('UPDATE studio_workspace SET rev=$2,payload=$3 WHERE id=$1 AND rev=$4 RETURNING id', [
    w.id,
    w.revision,
    seal(key, w),
    prev,
  ])
  expect(r.length, 'This workspace changed. Refresh and try again.', 409)
}
export async function blobLease<T>(
  blob: BlobStore,
  select: (workspaces: State[]) => { id: string; run: () => Promise<T> } | { skip: T },
): Promise<T> {
  const token = randomBytes(16).toString('hex')
  let job!: ReturnType<typeof select>
  await blob.update((doc) => {
    // Re-select on every ETag retry so the job uses the state that acquired the lease.
    job = select(doc.workspaces)
    if ('skip' in job) return false
    const { id } = job
    expect(!doc.leases.some((x) => x.id === id), 'Another update is in progress. Retry shortly.', 409)
    doc.leases.push({ id, token, until: Date.now() + 300000 })
    return true
  })
  if ('skip' in job) return job.skip
  const { id, run } = job
  try {
    return await run()
  } finally {
    await blob.update((doc) => {
      const index = doc.leases.findIndex((x) => x.id === id && x.token === token)
      if (index < 0) return false
      doc.leases.splice(index, 1)
      return true
    })
  }
}

export async function lease<T>(id: string, fn: () => Promise<T>) {
  const { sql, blob } = await db()
  if (blob) return blobLease(blob, () => ({ id, run: fn }))
  const token = randomBytes(16).toString('hex')
  const rows = await sql(
    "INSERT INTO studio_lease VALUES($1,$2,now()+interval '5 minutes') ON CONFLICT (id) DO UPDATE SET token=$2, until_at=excluded.until_at WHERE studio_lease.until_at<now() RETURNING id",
    [id, token],
  )
  expect(rows.length, 'Another update is in progress. Retry shortly.', 409)
  try {
    return await fn()
  } finally {
    await sql('DELETE FROM studio_lease WHERE id=$1 AND token=$2', [id, token])
  }
}
