import { createHmac } from 'node:crypto'
import postgres from 'postgres'
import { z } from 'zod'
import type { Analysis, Diagnostics, ResearchRun } from '../types'
import type { State } from './db'
import { type ResearchMetrics } from '../mastra'

const limit = 20
const age = 30 * 86400000
const ms = z.number().int().nonnegative()
const rate = z.number().min(0).max(1)
const measurement = z.object({
  traceId: z.string().regex(/^[a-f0-9]{32}$/),
  at: z.iso.datetime(),
  durationMs: ms,
  analysisMs: ms,
  validationMs: ms,
  evaluationMs: ms,
  records: ms,
  findings: ms,
  citationCoverage: rate,
  classifiedShare: rate,
  counterpointShare: rate,
  validation: z.union([z.literal(0), z.literal(1)]),
  exportState: z.enum(['local', 'flushed', 'failed']),
  status: z.enum(['ok', 'error']),
})

export function quality(a: Analysis): ResearchMetrics {
  const records = new Set(a.observations.map((o) => o.evidenceId))
  const classified = new Set(
    a.observations
      .filter((o) => o.theme !== 'Other feedback' && o.theme !== 'Needs review')
      .map((o) => o.evidenceId),
  )
  const fraction = (n: number, total: number) => (total ? n / total : 0)
  return {
    citationCoverage: fraction(
      a.findings.filter((f) => f.evidenceIds.length > 0 && f.evidenceIds.every((id) => records.has(id)))
        .length,
      a.findings.length,
    ),
    classifiedShare: fraction(classified.size, records.size),
    counterpointShare: fraction(
      a.findings.filter((f) => f.counterIds.some((id) => records.has(id))).length,
      a.findings.length,
    ),
    validation: 1,
  }
}

let pool: ReturnType<typeof postgres> | undefined
function connect() {
  if (pool) return pool
  const uri = process.env.HELION_METRICS_URL
  const ca = Buffer.from(process.env.HELION_METRICS_CA_BASE64 || '', 'base64').toString()
  if (!uri || !ca.includes('BEGIN CERTIFICATE')) throw Error('Metrics store unavailable.')
  const parsed = new URL(uri)
  if (
    !['postgres:', 'postgresql:'].includes(parsed.protocol) ||
    !parsed.hostname.endsWith('.pooler.supabase.com') ||
    !parsed.username.startsWith('helion_intel_metrics.') ||
    parsed.search
  )
    throw Error('Use the scoped Supabase pooler role.')
  pool = postgres(uri, {
    prepare: false,
    max_pipeline: 1,
    max: 1,
    idle_timeout: 10,
    connect_timeout: 5,
    ssl: { ca, rejectUnauthorized: true },
    onnotice: () => {},
  })
  return pool
}
function scope(id: string) {
  const secret = Buffer.from(process.env.HELION_DATA_KEY || '', 'base64')
  if (secret.length !== 32) throw Error('Missing scope key.')
  return createHmac('sha256', secret).update('helion/diagnostics/1/').update(id).digest('hex')
}

export async function recordRun(w: State, run: ResearchRun) {
  // Only opaque IDs, timings and numeric checks are admitted to the diagnostics store.
  const r = measurement.parse(run)
  w.researchRuns = [r, ...(w.researchRuns || []).filter((x) => Date.parse(x.at) > Date.now() - age)].slice(
    0,
    limit,
  )
  if (!process.env.HELION_METRICS_URL) return
  try {
    const key = scope(w.id)
    const sql = connect()
    await sql`insert into helion_intel_metrics.runs (
      workspace_key,trace_id,created_at,duration_ms,analysis_ms,validation_ms,evaluation_ms,records,findings,
      citation_coverage,classified_share,counterpoint_share,validation,export_state,status
    ) values (${key},${r.traceId},${r.at},${r.durationMs},${r.analysisMs},${r.validationMs},${r.evaluationMs},
      ${r.records},${r.findings},${r.citationCoverage},${r.classifiedShare},${r.counterpointShare},${r.validation},${r.exportState},${r.status})
      on conflict do nothing`
  } catch {
    console.warn('Evaluation history retained in encrypted workspace only.')
  }
}
export async function pruneRuns() {
  if (!process.env.HELION_METRICS_URL) return
  const sql = connect()
  await sql`delete from helion_intel_metrics.runs where created_at < now()-interval '30 days'`
}
export async function diagnostics(w: State): Promise<Diagnostics> {
  const info: Diagnostics = {
    mastra: Boolean(
      process.env.MASTRA_PLATFORM_ACCESS_TOKEN?.trim() && process.env.MASTRA_PROJECT_ID?.trim(),
    ),
    gateway: Boolean(process.env.MASTRA_GATEWAY_API_KEY?.trim()),
    supabase: !!process.env.HELION_METRICS_URL,
    scheduler:
      process.env.HELION_SCHEDULER === 'inngest' && process.env.INNGEST_SIGNING_KEY
        ? 'inngest'
        : process.env.HELION_SCHEDULER === 'vercel' && process.env.CRON_SECRET
          ? 'vercel'
          : process.env.HELION_LOCAL === '1' && process.env.HELION_SCHEDULER !== 'off'
            ? 'local'
            : 'off',
    history: 'workspace',
    runs: (w.researchRuns || []).filter((r) => Date.parse(r.at) > Date.now() - age).slice(0, limit),
    discoveryRuns: (w.discoveryRuns || [])
      .filter((r) => Date.parse(r.startedAt) > Date.now() - age)
      .slice(0, limit),
  }
  if (!info.supabase) return info
  try {
    const key = scope(w.id)
    const sql = connect()
    const rows =
      await sql`select trace_id as "traceId",created_at as "at",duration_ms as "durationMs",analysis_ms as "analysisMs",
      validation_ms as "validationMs",evaluation_ms as "evaluationMs",records,findings,citation_coverage as "citationCoverage",
      classified_share as "classifiedShare",counterpoint_share as "counterpointShare",validation,export_state as "exportState",status
      from helion_intel_metrics.runs where workspace_key=${key} and created_at>now()-interval '30 days'
      order by created_at desc limit ${limit}`
    const cloud = rows.map((row) => measurement.parse({ ...row, at: new Date(row.at).toISOString() }))
    const merged = new Map([...info.runs, ...cloud].map((r) => [r.traceId, r]))
    if (!info.runs.length || cloud.some((r) => r.traceId === info.runs[0].traceId)) info.history = 'supabase'
    info.runs = [...merged.values()].sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit)
  } catch {
    info.history = info.runs.length ? 'workspace' : 'unavailable'
  }
  return info
}
