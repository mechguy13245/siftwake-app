import type { Evidence, RecordInput } from './types'

// Keep the edit preview and the retention boundary in sync. Never copy old evidence into history.
const fieldNames = {
  text: 'Feedback text',
  product: 'Product',
  kind: 'Record type',
  externalId: 'External ID',
  numerator: 'Observed count',
  denominator: 'Eligible total',
  date: 'Date',
  country: 'Country',
  language: 'Language',
  rating: 'Rating',
  version: 'App version',
  url: 'Source link',
} satisfies Record<keyof RecordInput, string>

export function evidenceImpact(before: Evidence, after: RecordInput) {
  const changed = (Object.keys(fieldNames) as (keyof RecordInput)[]).filter((key) =>
    key === 'date' ? Date.parse(before.date) !== Date.parse(after.date) : before[key] !== after[key],
  )
  return {
    invalidates: changed.some((key) =>
      ['text', 'product', 'kind', 'externalId', 'numerator', 'denominator'].includes(key),
    ),
    fields: changed.map((key) => fieldNames[key]),
  }
}
