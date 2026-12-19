import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { BlobNotFoundError, BlobPreconditionFailedError, get, put } from '@vercel/blob'
import { expect, Problem, type State } from './db'
import type { Member } from '../types'

const path = 'helion-intel/v1/studio.bin'
const context = Buffer.from(path)
type Document = {
  version: 1
  workspaces: State[]
  members: (Member & { digest: string; workspace: string })[]
  leases: { id: string; token: string; until: number }[]
}

type Transport = {
  read(): Promise<{ bytes: Buffer; etag: string } | null>
  write(bytes: Buffer, etag?: string): Promise<boolean>
}

function vercel(token: string): Transport {
  return {
    async read() {
      try {
        // Never authorize a session from a cached membership list.
        const object = await get(path, { token, access: 'private', useCache: false })
        if (!object) return null
        expect(object.statusCode === 200 && object.blob.etag, 'Unavailable storage version.', 503)
        return {
          bytes: Buffer.from(await new Response(object.stream).arrayBuffer()),
          etag: object.blob.etag.replace(/^W\//, ''),
        }
      } catch (error) {
        if (error instanceof BlobNotFoundError) return null
        throw error
      }
    },
    async write(bytes, etag) {
      try {
        await put(path, bytes, {
          token,
          access: 'private',
          addRandomSuffix: false,
          contentType: 'application/octet-stream',
          ...(etag ? { allowOverwrite: true, ifMatch: etag } : { allowOverwrite: false }),
        })
        return true
      } catch (error) {
        if (
          error instanceof BlobPreconditionFailedError ||
          (!etag && error instanceof Error && /already exists/i.test(error.message))
        )
          return false
        throw error
      }
    },
  }
}

// One encrypted document suits the internal pilot. Its ETag protects updates across
// serverless instances. Workspace revisions additionally guard stale user requests.
export function createBlobStore(key: Buffer, io: Transport) {
  function encrypt(doc: Document) {
    const nonce = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, nonce)
    cipher.setAAD(context)
    return Buffer.concat([
      nonce,
      cipher.update(JSON.stringify(doc), 'utf8'),
      cipher.final(),
      cipher.getAuthTag(),
    ])
  }
  async function load(): Promise<{ doc: Document; etag?: string }> {
    const stored = await io.read()
    if (!stored) return { doc: { version: 1, workspaces: [], members: [], leases: [] } }
    const { bytes, etag } = stored
    expect(etag && bytes.length > 28, 'Invalid studio storage.', 503)
    const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
    cipher.setAAD(context)
    cipher.setAuthTag(bytes.subarray(-16))
    const doc: Document = JSON.parse(
      Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]).toString('utf8'),
    )
    expect(
      doc.version === 1 &&
        Array.isArray(doc.workspaces) &&
        Array.isArray(doc.members) &&
        Array.isArray(doc.leases),
      'Unknown studio storage version.',
      503,
    )
    return { doc, etag }
  }
  return {
    async read() {
      return (await load()).doc
    },
    // The synchronous mutation may run again after contention. It must have no
    // external effects. Never retry an ambiguous network failure, only an ETag conflict.
    async update(change: (doc: Document) => boolean) {
      for (let attempt = 0; attempt < 4; attempt++) {
        const { doc, etag } = await load()
        const now = Date.now()
        doc.members = doc.members.filter((m) => Date.parse(m.expires) > now)
        doc.leases = doc.leases.filter((l) => l.until > now)
        if (!change(doc)) return
        if (await io.write(encrypt(doc), etag)) return
      }
      throw new Problem('The studio changed. Refresh and try again.', 409)
    },
  }
}
export function privateStorage(key: Buffer, token: string) {
  return createBlobStore(key, vercel(token))
}
export type BlobStore = ReturnType<typeof createBlobStore>
