import { z } from 'zod'
import { gnomeConfigured } from '../gnome'
import type { Source, RecordInput } from '../types'
import { normalize, SourceError } from './records'
import { allowedEndpoint, type Send } from './http'

export type Batch = { rows: RecordInput[]; deletedIds: string[]; cursor?: string; errors: string[] }
export type Context = {
  source: Source
  existingIds: string[]
  cursor?: string
  send: Send
  started: string
  add: (input: unknown) => void
  remove: (externalId: string) => void
  hasErrors: () => boolean
}

export function checked<T>(schema: z.ZodType<T>, value: unknown): T {
  const res = schema.safeParse(value)
  if (!res.success) throw new SourceError('Provider response does not match the approved feed schema.')
  return res.data
}

export function secret(source: Source, key: string) {
  if (!/^[A-Z][A-Z0-9_]{0,63}$/.test(source.configKey))
    throw new SourceError('Invalid feed configuration prefix.')
  const value = process.env[source.configKey + '_' + key]?.trim()
  if (!value) throw new SourceError('Feed credentials are missing. Check the environment settings.')
  return value
}
export function configured(source: Source): boolean {
  try {
    switch (source.provider) {
      case 'manual':
        return true
      case 'gnome':
        return gnomeConfigured(source)
      case 'apple':
        return (
          /^\d+$/.test(secret(source, 'APP_ID')) &&
          ['KEY_ID', 'ISSUER_ID', 'PRIVATE_KEY'].every((k) => secret(source, k))
        )
      case 'play':
        return (
          /^[a-zA-Z][\w]*(?:\.[a-zA-Z][\w]*)+$/.test(secret(source, 'PACKAGE')) &&
          !!secret(source, 'CLIENT_EMAIL') &&
          !!secret(source, 'PRIVATE_KEY')
        )
      case 'reddit':
        return (
          secret(source, 'APPROVED') === 'yes' &&
          ['CLIENT_ID', 'CLIENT_SECRET', 'QUERY', 'USER_AGENT'].every((k) => secret(source, k))
        )
      case 'licensed': {
        const url = new URL(secret(source, 'URL'))
        return allowedEndpoint(url) && !url.search && !!secret(source, 'TOKEN')
      }
      default:
        return false
    }
  } catch {
    return false
  }
}
export const bearer = (token: string) => ({ Authorization: 'Bearer ' + token })
export const tokenResponse = z.object({ access_token: z.string().min(1).max(16384) })
export function checkPage(page: number) {
  if (page > 10)
    throw new SourceError('More than 10 pages of feedback. Narrow this feed or backfill separately.')
}

export function makeBatch(source: Source) {
  const rows = new Map<string, RecordInput>()
  const removed = new Set<string>()
  const errors: string[] = []
  let read = 0
  const cutoff = Date.now() - source.retentionDays * 86_400_000
  return {
    add(input: unknown) {
      read++
      try {
        const row = normalize(input)
        if (row.product !== source.product || !row.externalId)
          throw new SourceError('Missing record ID or incorrect product.')
        rows.set(row.externalId, row)
      } catch (e) {
        errors.push('Record ' + read + ': ' + (e instanceof SourceError ? e.message : 'Invalid record.'))
      }
    },
    hasErrors: () => errors.length > 0,
    remove(id: string) {
      removed.add(id)
    },
    finish(cursor: string | undefined): Batch {
      for (const [id, row] of rows) if (Date.parse(row.date) < cutoff) removed.add(id)
      for (const id of removed) rows.delete(id)
      return { rows: [...rows.values()], deletedIds: [...removed], cursor, errors }
    },
  }
}
