import { randomBytes } from 'node:crypto'
import type { ObservabilityExporter } from '@mastra/core/observability'

const serviceName = 'helion-intel'
const stages = ['analysis', 'validation', 'evaluation'] as const
const criteria = {
  citationCoverage: 'Share of findings with supporting citations',
  classifiedShare: 'Share of eligible records classified',
  counterpointShare: 'Share of findings with a counterpoint',
  validation: 'Whether the evidence validator accepted the analysis',
  topicAgreement: 'Synthetic primary topic accuracy',
  keywordAgreement: 'Synthetic keyword baseline accuracy',
} as const
export type ResearchMetrics = Record<
  'citationCoverage' | 'classifiedShare' | 'counterpointShare' | 'validation',
  number
> &
  Partial<Record<'topicAgreement' | 'keywordAgreement', number>>
export type ResearchStage = (typeof stages)[number]
type Stage = <R>(name: ResearchStage, fn: () => R | Promise<R>) => Promise<R>
type Score = (metrics: ResearchMetrics) => Promise<void>
type ExportState = 'local' | 'flushed' | 'failed'

async function start(traceId: string, fail: () => void, synthetic: boolean) {
  const [{ Observability, MastraPlatformExporter }, { SpanType }, { createScorer }, { noopLogger }] =
    await Promise.all([
      import('@mastra/observability'),
      import('@mastra/core/observability'),
      import('@mastra/core/evals'),
      import('@mastra/core/logger'),
    ])

  // Exporter errors can contain response bodies. Record only the failure bit.
  const logger = { ...noopLogger, warn: fail, error: fail, trackException: fail }
  const accessToken = process.env.MASTRA_PLATFORM_ACCESS_TOKEN?.trim()
  const projectId = process.env.MASTRA_PROJECT_ID?.trim()
  const cloud = !!(accessToken && projectId)
  let ended = false
  const expected = new Set<string>()
  const observed = new Set<string>()
  const audit: ObservabilityExporter = {
    name: 'helion-local',
    onTracingEvent(event) {
      return this.exportTracingEvent(event)
    },
    async exportTracingEvent({ type, exportedSpan }) {
      if (type === 'span_ended' && exportedSpan.traceId === traceId && exportedSpan.isRootSpan) ended = true
    },
    onScoreEvent({ score }) {
      if (score.traceId === traceId) observed.add(score.scorerId)
    },
    async flush() {},
    async shutdown() {},
  }
  const exporters = [audit]
  if (cloud) {
    exporters.push(
      new MastraPlatformExporter({
        accessToken,
        projectId,
        logger,
        // Ignore endpoint overrides, including ones inherited from other projects.
        resolveFromEnv: false,
        maxRetries: 1,
        byteBatching: { uploadTimeoutMs: 2500 },
      }),
    )
  }
  const observability = new Observability({ configs: { default: { serviceName, exporters } } })
  observability.setLogger({ logger })
  const instance = observability.getDefaultInstance()
  if (!instance) throw new Error('Missing trace instance')
  const root = instance.startSpan({
    type: SpanType.GENERIC,
    name: synthetic ? 'synthetic-holdout' : 'research',
    traceId,
  })
  return {
    cloud,
    child(name: ResearchStage) {
      if (!stages.includes(name)) throw new Error('Unexpected research stage')
      return root.createChildSpan({ type: SpanType.GENERIC, name })
    },
    async score(metrics: Partial<ResearchMetrics>) {
      // Only numeric aggregates cross this boundary. Never spread caller objects
      // into the SDK or automatically trace the return value of an application fn.
      for (const key of Object.keys(criteria) as (keyof ResearchMetrics)[]) {
        const value = metrics[key]
        if (value === undefined) continue
        if (!Number.isFinite(value) || value < 0 || value > 1) {
          fail()
          continue
        }
        const scorer = createScorer<never, number>({ id: key, description: criteria[key] }).generateScore(
          ({ run }) => run.output,
        )
        const result = await scorer.run({ output: value })
        if (typeof result.score !== 'number' || !Number.isFinite(result.score)) {
          fail()
          continue
        }
        expected.add(key)
        await observability.addScore({
          traceId,
          spanId: root.id,
          correlationContext: { serviceName },
          score: { scorerId: key, scorerName: criteria[key], scoreSource: 'automated', score: result.score },
        })
      }
    },
    async finish() {
      try {
        root.end()
        await observability.flush()
        if (!ended || [...expected].some((key) => !observed.has(key))) fail()
      } finally {
        await observability.shutdown()
      }
    },
  }
}

/** Scope the SDK to one execution. A serverless request must finish its own exports. */
export async function withResearchTrace<T>(
  run: (stage: Stage, score: Score) => Promise<T>,
  synthetic = false,
): Promise<{ value: T; traceId: string; exportState: ExportState }> {
  const traceId = randomBytes(16).toString('hex')
  let failed = false
  const fail = () => {
    failed = true
  }
  const trace = await start(traceId, fail, synthetic).catch(() => {
    fail()
    return undefined
  })
  const stage: Stage = async (name, fn) => {
    let span
    try {
      span = trace?.child(name)
    } catch {
      fail()
    }
    try {
      return await fn()
    } finally {
      try {
        span?.end()
      } catch {
        fail()
      }
    }
  }
  let scored = false
  let value: T
  try {
    value = await run(stage, async (metrics) => {
      scored = true
      await trace?.score(metrics).catch(fail)
    })
  } catch (error) {
    if (!scored) await trace?.score({ validation: 0 }).catch(fail)
    throw error
  } finally {
    await trace?.finish().catch(fail)
  }
  // The SDK exposes queue completion, not a durable acknowledgement from the dashboard.
  return { value, traceId, exportState: failed ? 'failed' : trace?.cloud ? 'flushed' : 'local' }
}
