import { parse } from 'csv-parse/sync'
import { z } from 'zod'
import type { RecordInput } from '../types'

/** These messages can appear in a run log. Never put source content into them. */
export class SourceError extends Error {}

function clean(value: string) {
  return value
    .normalize('NFC')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .trim()
}

export function redact(text: string) {
  return clean(text)
    .replace(/\b(?:https?:\/\/|www\.)\S+/giu, '[link]')
    .replace(
      /(?<![\p{L}\p{N}._%+'-])[\p{L}\p{N}._%+'-]+(?:@|[ \t]+@[ \t]+)[\p{L}\p{N}.-]+\.[\p{L}]{2,}/giu,
      '[email]',
    )
    .replace(/(?:^|(?<=\s|\())(?:@|\/?u\/)[\w.-]+/giu, '[handle]')
    .replace(
      /\b(?:password|api[_ -]?key|authorization|secret|access[_ -]?token)\s*[:=]\s*(?:bearer\s+)?\S+/giu,
      '[credential]',
    )
    .replace(
      /(?<![\w$€£₹])(?:\+?\d{1,3}[ .-]?)?(?:\(\d{2,5}\)|\d{2,5})[ .-]?\d{2,5}[ .-]?\d{3,6}(?:[ .-]?\d{2,5})?(?!\w)/gu,
      (match) => (/^(?:\d{4}[-.]\d{2}[-.]\d{2}|\d{2}[-.]\d{2}[-.]\d{4})$/.test(match) ? match : '[number]'),
    )
}

const required = ['text', 'product', 'kind', 'date']
const keys = [
  ...required,
  'externalId',
  'country',
  'language',
  'rating',
  'version',
  'url',
  'numerator',
  'denominator',
]
const count = z
  .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(z.number().int().nonnegative())
const date = z
  .union([z.iso.date(), z.iso.datetime({ offset: true })])
  .transform((s) => new Date(s))
  .refine((d) => Number.isFinite(d.getTime()) && d.getTime() <= Date.now() + 300_000)
  .transform((d) => d.toISOString())
const record = z.strictObject({
  text: z.string().max(4000).transform(redact).pipe(z.string().min(1).max(4000)),
  product: z
    .string()
    .max(120)
    .transform(clean)
    .pipe(
      z
        .string()
        .min(1)
        .regex(/^[^\r\n\t]+$/),
    ),
  kind: z.enum(['review', 'support', 'interview', 'survey', 'event', 'release', 'social']),
  date,
  externalId: z
    .string()
    .regex(/^[a-zA-Z0-9_\-.:/+=]{1,256}$/)
    .optional(),
  country: z
    .string()
    .regex(/^[a-zA-Z]{2,3}$/)
    .transform((s) => s.toUpperCase())
    .optional(),
  language: z
    .string()
    .max(35)
    .transform((s, ctx) => {
      try {
        return Intl.getCanonicalLocales(s)[0]
      } catch {
        ctx.addIssue({ code: 'custom', message: 'Invalid language' })
        return z.NEVER
      }
    })
    .optional(),
  rating: count.pipe(z.number().min(1).max(5)).optional(),
  version: z
    .string()
    .max(64)
    .regex(/^[^\x00-\x1F@]+$/)
    .optional(),
  url: z
    .string()
    .max(2048)
    .transform((s, ctx) => {
      try {
        const url = new URL(s)
        if (
          url.protocol === 'https:' &&
          !url.username &&
          !url.password &&
          !url.port &&
          url.hostname.includes('.') &&
          !url.hostname.endsWith('.local') &&
          !url.hostname.endsWith('.localhost') &&
          !/^\d+\.\d+\.\d+\.\d+$/.test(url.hostname)
        ) {
          // Discard unexpected query parameters and fragments from citation links.
          for (const [key, value] of [...url.searchParams]) {
            if (
              !['id', 'reviewId', 'i', 'hl', 'gl', 'v'].includes(key) ||
              !/^[a-zA-Z0-9._-]{1,128}$/.test(value)
            )
              url.searchParams.delete(key)
          }
          url.hash = ''
          return url.toString()
        }
      } catch {
        /* Fixed error below */
      }
      ctx.addIssue({ code: 'custom', message: 'Invalid record URL' })
      return z.NEVER
    })
    .optional(),
  numerator: count.optional(),
  denominator: count.optional(),
})

export function normalize(input: unknown): RecordInput {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new SourceError('Expected a feedback record.')
  const fields = Object.fromEntries(
    Object.entries(input)
      .map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])
      .filter(([, v]) => v !== '' && v != null),
  )
  const checked = record.safeParse(fields)
  if (!checked.success) {
    const field = checked.error.issues[0]?.path[0]
    if (field === 'date')
      throw new SourceError('Use YYYY-MM-DD or a timestamp with timezone. Future dates are not accepted.')
    if (field === 'text') throw new SourceError('Enter feedback between 1 and 4,000 characters.')
    if (field === 'rating') throw new SourceError('Rating must be a whole number from 1 to 5.')
    throw new SourceError(
      typeof field === 'string' && keys.includes(field)
        ? 'Invalid ' + field + '.'
        : 'Unexpected feedback fields.',
    )
  }
  const row = checked.data
  if (row.kind === 'event') {
    if (
      row.numerator === undefined ||
      !row.denominator ||
      row.numerator > row.denominator ||
      row.rating !== undefined
    )
      throw new SourceError(
        'Events require 0 ≤ numerator ≤ denominator, a positive denominator and no rating.',
      )
  } else if (row.numerator !== undefined || row.denominator !== undefined)
    throw new SourceError('Only events may include observed counts.')
  return row
}

export function parseCSV(csv: string): { rows: RecordInput[]; errors: string[]; rowNumbers?: number[] } {
  const rows: RecordInput[] = [],
    errors: string[] = []
  if (typeof csv !== 'string' || Buffer.byteLength(csv) > 3_000_000)
    return { rows, errors: ['Use a CSV no larger than 3 MB.'] }
  let data: string[][]
  try {
    data = parse(csv, {
      bom: true,
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
      max_record_size: 16_384,
      to: 502,
    })
  } catch {
    return { rows, errors: ['CSV could not be read. Check quotes and row lengths.'] }
  }
  const header = (data.shift() ?? []).map((k) =>
    keys.find((key) => key.toLowerCase() === k.toLowerCase().replaceAll('_', '')),
  )
  if (
    header.some((k) => !k) ||
    new Set(header).size !== header.length ||
    required.some((k) => !header.includes(k))
  )
    return {
      rows,
      errors: [
        'Use text,product,kind,date and only supported optional columns. Each header must appear once.',
      ],
    }
  if (!data.length || data.length > 500) return { rows, errors: ['Include between 1 and 500 feedback rows.'] }
  // Preserve CSV record numbers for workspace validation after malformed records are skipped.
  const rowNumbers: number[] = []
  data.forEach((values, i) => {
    try {
      if (values.length !== header.length) throw new SourceError('Unexpected column count.')
      rows.push(normalize(Object.fromEntries(header.map((key, j) => [key!, values[j]]))))
      rowNumbers.push(i + 2)
    } catch (error) {
      errors.push(
        'Row ' + (i + 2) + ': ' + (error instanceof SourceError ? error.message : 'Invalid record.'),
      )
    }
  })
  return { rows, errors, rowNumbers }
}
