import type { Source } from './types'
import { configured, makeBatch, type Batch } from './connectors/common'
import { createTransport, type Send } from './connectors/http'
import { SourceError } from './connectors/records'
import { apple, play } from './connectors/stores'
import { licensed, reddit } from './connectors/feeds'
import { gnome } from './connectors/gnome'

export { normalize, parseCSV } from './connectors/records'
export { configured } from './connectors/common'

export async function scan(
  source: Source,
  cursor?: string,
  existingIds: string[] = [],
  send: Send = createTransport(),
): Promise<Batch> {
  if (source.provider === 'manual') throw new SourceError('Add manual records by note or CSV.')
  if (!configured(source)) throw new SourceError('Provider credentials or approvals are missing or invalid.')
  const started = new Date().toISOString()
  if (
    !source.enabled ||
    !source.policy.trim() ||
    !/^\d{4}-\d{2}-\d{2}$/.test(source.expires) ||
    source.expires < started.slice(0, 10)
  )
    throw new SourceError('The source must be enabled with a current agreement.')
  if (cursor && (!Number.isFinite(Date.parse(cursor)) || Date.parse(cursor) > Date.parse(started)))
    throw new SourceError('Invalid synchronization time. Check the source cursor.')
  const batch = makeBatch(source)
  try {
    const run = { apple, play, licensed, reddit, gnome }[source.provider]
    const next = await run({ source, existingIds, cursor, send, started, ...batch })
    const result = batch.finish(next)
    if (result.errors.length) result.cursor = cursor
    return result
  } catch (e) {
    // Provider errors can contain credentials, signed requests or consumer text.
    const failure =
      e instanceof SourceError
        ? e
        : new SourceError('Synchronization failed. Check credentials, source data and agreement settings.')
    // Even if a later page fails, honor validated withdrawals immediately. Do not
    // publish incomplete data or move past the last successful synchronization.
    const { deletedIds } = batch.finish(cursor)
    if (!deletedIds.length) throw failure
    return { deletedIds, rows: [], cursor, errors: [failure.message] }
  }
}
