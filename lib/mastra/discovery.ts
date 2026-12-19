import { randomBytes } from 'node:crypto'
import type { ObservabilityExporter, Span, SpanType } from '@mastra/core/observability'

const serviceName = 'helion-intel'
const maximumStages = 32
const maximumDuration = 3_600_000
const stageNames = [
  'target_read',
  'provider_request',
  'report_validation',
  'domain_validation',
  'competitor_read',
  'monitoring_read',
  'change_detection',
] as const
const failureCodes = [
  'internal_error',
  'read_failed',
  'input_invalid',
  'research_not_configured',
  'provider_auth',
  'provider_rate_limit',
  'provider_unavailable',
  'provider_timeout',
  'provider_truncated',
  'provider_paused',
  'provider_refused',
  'provider_invalid_json',
  'provider_budget_exceeded',
  'provider_response_too_large',
  'target_unverified',
  'report_invalid_json',
  'report_schema_invalid',
  'profile_unverified',
  'profile_identity_unverified',
  'profile_category_evidence_unverified',
  'no_grounded_competitors',
  'research_partial',
] as const

const metricLimits = {
  inputTokens: 10_000_000,
  outputTokens: 10_000_000,
  cacheReadTokens: 10_000_000,
  cacheWriteTokens: 10_000_000,
  webSearchRequests: 100,
  providerAttempts: 100,
  candidateCount: 1000,
  acceptedCount: 1000,
  rejectedCount: 1000,
  citationCount: 1000,
  groundedCount: 1000,
  observationCount: 1000,
  pageCount: 1000,
  failedPageCount: 1000,
  changeCount: 1000,
  responseBytes: 10_000_000,
  httpStatus: 599,
  groundingScore: 1,
  targetEvidenceScore: 1,
} as const
const scoreNames = {
  groundingScore: 'Share of competitor candidates accepted with source grounding',
  targetEvidenceScore: 'Whether product claims matched the supplied target evidence',
} as const
const evaluationCriteria = {
  identity: 'Whether the independent rubric accepted the product identity',
  'target-url': 'Whether research remained attached to the submitted domain',
  category: 'Whether all independently authored category dimensions matched',
  audience: 'Whether the audience matched the independently established users',
  'competitor-count': 'Whether the report included three to five evidenced alternatives',
  'distinct-products': 'Whether alternatives were distinct and excluded the target',
  'public-urls': 'Whether every competitor and citation used a public HTTPS URL',
  'official-citations': 'Whether each competitor had an official-domain citation',
  'target-citations': 'Whether the target had an official-domain citation',
  relevance: 'Whether overlap explanations matched the expected use case',
  'market-anchors': 'Whether enough independently listed alternatives matched',
  'observation-sources': 'Whether observations referenced their official product domain',
  'claim-attribution': 'Whether vendor claims were explicitly attributed',
} as const

export type DiscoveryOperation = 'discovery' | 'monitoring'
export type DiscoveryStage = (typeof stageNames)[number]
export type DiscoveryFailureCode = (typeof failureCodes)[number]
export type DiscoveryMetrics = Partial<Record<keyof typeof metricLimits, number>>
export type DiscoveryEvaluationMetrics = Partial<Record<keyof typeof evaluationCriteria, number>>
export type DiscoveryEvaluationPublication = {
  exportState: 'local' | 'flushed' | 'failed' | 'skipped'
  scoreCount: number
}
export type DiscoveryOutcome = 'success' | 'partial' | 'failed'
export type DiscoveryStageDiagnostic = {
  stage: DiscoveryStage | 'unknown_stage'
  status: 'success' | 'failed'
  durationMs: number
  failureCode?: DiscoveryFailureCode
  metrics: DiscoveryMetrics
}
export type DiscoveryDiagnostics = {
  traceId: string
  rootSpanId?: string
  operation: DiscoveryOperation
  synthetic?: true
  startedAt: string
  finishedAt: string
  durationMs: number
  status: DiscoveryOutcome
  failureCode?: DiscoveryFailureCode
  failureStage?: DiscoveryStageDiagnostic['stage']
  exportState: 'local' | 'flushed' | 'failed'
  droppedStages: number
  stages: DiscoveryStageDiagnostic[]
}
export type DiscoveryStageRecorder = {
  /** Copies only finite, bounded numbers from the fixed metric allowlist. */
  metrics: (values: DiscoveryMetrics) => void
  /** Marks a caught or aggregate failure without discarding useful stage results. */
  failed: (code: DiscoveryFailureCode) => void
}
export type DiscoveryTrace = {
  readonly traceId: string
  stage: <T>(
    name: DiscoveryStage,
    work: (recorder: DiscoveryStageRecorder) => T | Promise<T>,
    fallbackCode?: DiscoveryFailureCode,
  ) => Promise<T>
  /** Call when orchestration catches an error or intentionally returns partial results. */
  outcome: (status: DiscoveryOutcome, code?: DiscoveryFailureCode) => void
}

function safeCode(value: unknown): DiscoveryFailureCode | undefined {
  return typeof value === 'string' && (failureCodes as readonly string[]).includes(value)
    ? (value as DiscoveryFailureCode)
    : undefined
}

/** Read only fixed codes. Error messages, stacks, causes and diagnostic payloads never cross this boundary. */
export function discoveryFailureCode(
  error: unknown,
  fallback: DiscoveryFailureCode = 'internal_error',
): DiscoveryFailureCode {
  try {
    if (error && typeof error === 'object') {
      const typed = error as { code?: unknown; diagnostics?: { reason?: unknown } }
      const reason = safeCode(typed.diagnostics?.reason) || safeCode(typed.code)
      if (reason) return reason
      const compatible = {
        not_configured: 'research_not_configured',
        unavailable: 'provider_unavailable',
        rate_limited: 'provider_rate_limit',
        invalid_response: 'report_schema_invalid',
        timeout: 'provider_timeout',
      } as const
      if (typeof typed.code === 'string' && Object.hasOwn(compatible, typed.code))
        return compatible[typed.code as keyof typeof compatible]
    }
  } catch {
    // A malformed error getter must not interfere with the application failure.
  }
  return safeCode(fallback) || 'internal_error'
}

function copyMetrics(values: DiscoveryMetrics, target: DiscoveryMetrics) {
  if (!values || typeof values !== 'object') return
  for (const key of Object.keys(metricLimits) as (keyof DiscoveryMetrics)[]) {
    let value: unknown
    try {
      value = values[key]
    } catch {
      continue
    }
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > metricLimits[key])
      continue
    if (key === 'httpStatus' && value < 100) continue
    if (!(key in scoreNames) && !Number.isInteger(value)) continue
    target[key] = value
  }
}

const duration = (start: number) =>
  Math.min(maximumDuration, Math.max(0, Math.round(performance.now() - start)))

/** Attach an unchanged independent rubric to an existing trace, without publishing another run. */
export async function publishDiscoveryEvaluation(
  traceId: string,
  spanId: string,
  values: DiscoveryEvaluationMetrics,
): Promise<DiscoveryEvaluationPublication> {
  if (
    typeof traceId !== 'string' ||
    typeof spanId !== 'string' ||
    !/^[a-f0-9]{32}$/.test(traceId) ||
    !/^[a-f0-9]{16}$/.test(spanId)
  )
    return { exportState: 'failed', scoreCount: 0 }
  const metrics: DiscoveryEvaluationMetrics = {}
  if (values && typeof values === 'object')
    for (const key of Object.keys(evaluationCriteria) as (keyof DiscoveryEvaluationMetrics)[]) {
      try {
        const value = values[key]
        if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1)
          metrics[key] = value
      } catch {
        // An invalid getter cannot leak its error or prevent other numeric scores.
      }
    }
  const scoreCount = Object.keys(metrics).length
  if (!scoreCount) return { exportState: 'skipped', scoreCount }
  const accessToken = process.env.MASTRA_PLATFORM_ACCESS_TOKEN?.trim()
  const projectId = process.env.MASTRA_PROJECT_ID?.trim()
  if (!accessToken || !projectId) return { exportState: 'local', scoreCount }
  let failed = false
  const fail = () => {
    failed = true
  }
  let observability: import('@mastra/observability').Observability | undefined
  try {
    const [{ Observability, MastraPlatformExporter }, { noopLogger }] = await Promise.all([
      import('@mastra/observability'),
      import('@mastra/core/logger'),
    ])
    const logger = { ...noopLogger, warn: fail, error: fail, trackException: fail }
    const expected = new Set(Object.keys(metrics).map((key) => 'discovery.evaluation.' + key))
    const observed = new Set<string>()
    const audit: ObservabilityExporter = {
      name: 'discovery-evaluation-local-audit',
      onTracingEvent() {},
      async exportTracingEvent() {},
      onScoreEvent({ score }) {
        if (score.traceId === traceId && score.spanId === spanId) observed.add(score.scorerId)
      },
      async flush() {},
      async shutdown() {},
    }
    const platform = new MastraPlatformExporter({
      accessToken,
      projectId,
      logger,
      resolveFromEnv: false,
      maxRetries: 1,
      maxBatchSize: 128,
      byteBatching: { maxBatchBytes: 64 * 1024, maxConcurrentUploads: 2, uploadTimeoutMs: 2500 },
    })
    observability = new Observability({
      configs: { default: { serviceName, exporters: [audit, platform] } },
    })
    observability.setLogger({ logger })
    for (const key of Object.keys(metrics) as (keyof DiscoveryEvaluationMetrics)[])
      await observability.addScore({
        traceId,
        spanId,
        correlationContext: { serviceName },
        score: {
          scorerId: 'discovery.evaluation.' + key,
          scorerName: evaluationCriteria[key],
          scoreSource: 'automated',
          score: metrics[key]!,
        },
      })
    await observability.flush()
    if ([...expected].some((key) => !observed.has(key))) fail()
  } catch {
    fail()
  } finally {
    await observability?.shutdown().catch(fail)
  }
  return { exportState: failed ? 'failed' : 'flushed', scoreCount }
}

async function start(traceId: string, operation: DiscoveryOperation, fail: () => void, synthetic: boolean) {
  const accessToken = process.env.MASTRA_PLATFORM_ACCESS_TOKEN?.trim()
  const projectId = process.env.MASTRA_PROJECT_ID?.trim()
  if (!accessToken || !projectId) return undefined
  const [{ Observability, MastraPlatformExporter }, { SpanType }, { noopLogger }] = await Promise.all([
    import('@mastra/observability'),
    import('@mastra/core/observability'),
    import('@mastra/core/logger'),
  ])
  // The SDK may log collector response bodies; retain only a failure bit.
  const logger = { ...noopLogger, warn: fail, error: fail, trackException: fail }
  let rootEnded = false
  const expectedScores = new Set<string>()
  const observedScores = new Set<string>()
  const audit: ObservabilityExporter = {
    name: 'discovery-local-audit',
    onTracingEvent(event) {
      return this.exportTracingEvent(event)
    },
    async exportTracingEvent({ type, exportedSpan }) {
      if (type === 'span_ended' && exportedSpan.traceId === traceId && exportedSpan.isRootSpan)
        rootEnded = true
    },
    onScoreEvent({ score }) {
      if (score.traceId === traceId) observedScores.add(score.spanId + ':' + score.scorerId)
    },
    async flush() {},
    async shutdown() {},
  }
  const platform = new MastraPlatformExporter({
    accessToken,
    projectId,
    logger,
    resolveFromEnv: false,
    maxRetries: 1,
    maxBatchSize: 128,
    byteBatching: { maxBatchBytes: 64 * 1024, maxConcurrentUploads: 2, uploadTimeoutMs: 2500 },
  })
  const observability = new Observability({
    configs: { default: { serviceName, exporters: [audit, platform] } },
  })
  observability.setLogger({ logger })
  const instance = observability.getDefaultInstance()
  if (!instance) throw new Error('Missing discovery trace instance')
  const root = instance.startSpan({
    type: SpanType.GENERIC,
    name: (synthetic ? 'synthetic-' : '') + 'competitor-' + operation,
    traceId,
  })
  return {
    rootSpanId: root.id,
    child(name: DiscoveryStageDiagnostic['stage']) {
      return root.createChildSpan({ type: SpanType.GENERIC, name })
    },
    async score(spanId: string, metrics: DiscoveryMetrics) {
      for (const key of Object.keys(scoreNames) as (keyof typeof scoreNames)[]) {
        const value = metrics[key]
        if (value === undefined) continue
        const scorerId = 'discovery.' + key
        expectedScores.add(spanId + ':' + scorerId)
        await observability.addScore({
          traceId,
          spanId,
          correlationContext: { serviceName },
          score: {
            scorerId,
            scorerName: scoreNames[key],
            scoreSource: 'automated',
            score: value,
          },
        })
      }
    },
    async finish(diagnostic: Omit<DiscoveryDiagnostics, 'exportState' | 'stages'>) {
      try {
        root.end({
          outcome: diagnostic.status === 'failed' ? 'error' : 'success',
          ...(diagnostic.failureCode ? { stopReason: diagnostic.failureCode } : {}),
          metadata: {
            operation,
            ...(synthetic ? { synthetic: true } : {}),
            status: diagnostic.status,
            durationMs: diagnostic.durationMs,
            droppedStages: diagnostic.droppedStages,
            ...(diagnostic.failureCode ? { failureCode: diagnostic.failureCode } : {}),
            ...(diagnostic.failureStage ? { failureStage: diagnostic.failureStage } : {}),
          },
        })
        await observability.flush()
        if (!rootEnded || [...expectedScores].some((key) => !observedScores.has(key))) fail()
      } finally {
        await observability.shutdown()
      }
    },
  }
}

/**
 * One request owns one bounded trace and flush. Results and exceptions are never passed
 * to the SDK. Completion receives safe diagnostics even when application work throws.
 */
export async function withDiscoveryTrace<T>(
  operation: DiscoveryOperation,
  work: (trace: DiscoveryTrace) => T | Promise<T>,
  onComplete?: (diagnostics: DiscoveryDiagnostics) => void,
  options: { synthetic?: boolean } = {},
): Promise<T> {
  const traceId = randomBytes(16).toString('hex')
  const startedAt = new Date().toISOString()
  const startTime = performance.now()
  const safeOperation = operation === 'monitoring' ? 'monitoring' : 'discovery'
  let exportFailed = false
  const fail = () => {
    exportFailed = true
  }
  const synthetic = options.synthetic === true
  const sdk = await start(traceId, safeOperation, fail, synthetic).catch(() => {
    fail()
    return undefined
  })
  const stages: DiscoveryStageDiagnostic[] = []
  const failedStages: { error?: unknown; threw: boolean; diagnostic: DiscoveryStageDiagnostic }[] = []
  let droppedStages = 0
  let status: DiscoveryOutcome = 'success'
  let failureCode: DiscoveryFailureCode | undefined
  let failureStage: DiscoveryStageDiagnostic['stage'] | undefined
  let finished = false
  const trace: DiscoveryTrace = {
    traceId,
    outcome(next, code) {
      if (finished) return
      if (next === 'success' || next === 'partial' || next === 'failed') status = next
      const requested = safeCode(code)
      const latest =
        (requested && failedStages.findLast((entry) => entry.diagnostic.failureCode === requested)) ||
        failedStages.at(-1)
      failureCode = status === 'success' ? undefined : requested || latest?.diagnostic.failureCode
      failureStage = status === 'success' ? undefined : latest?.diagnostic.stage
    },
    async stage(name, task, fallbackCode) {
      const stageStart = performance.now()
      const safeName = (stageNames as readonly string[]).includes(name) ? name : 'unknown_stage'
      const item: DiscoveryStageDiagnostic = {
        stage: safeName,
        status: 'success',
        durationMs: 0,
        metrics: {},
      }
      const record = !finished && stages.length < maximumStages
      if (record) stages.push(item)
      else droppedStages = Math.min(1000, droppedStages + 1)
      let span: Span<SpanType.GENERIC> | undefined
      if (record) {
        try {
          span = sdk?.child(safeName)
        } catch {
          fail()
        }
      }
      let stageFinished = false
      try {
        return await task({
          metrics(values) {
            if (record && !stageFinished && !finished) copyMetrics(values, item.metrics)
          },
          failed(code) {
            if (!record || stageFinished || finished) return
            item.status = 'failed'
            item.failureCode = safeCode(code) || 'internal_error'
            if (!failedStages.some((entry) => entry.diagnostic === item))
              failedStages.push({ threw: false, diagnostic: item })
          },
        })
      } catch (error) {
        item.status = 'failed'
        const fallback = fallbackCode || (safeName.endsWith('_read') ? 'read_failed' : 'internal_error')
        item.failureCode = discoveryFailureCode(error, fallback)
        if (record) {
          const existing = failedStages.find((entry) => entry.diagnostic === item)
          if (existing) {
            existing.error = error
            existing.threw = true
          } else failedStages.push({ error, threw: true, diagnostic: item })
        }
        throw error
      } finally {
        stageFinished = true
        item.durationMs = duration(stageStart)
        if (span) {
          try {
            span.end({
              outcome: item.status === 'failed' ? 'error' : 'success',
              ...(item.failureCode ? { stopReason: item.failureCode } : {}),
              metadata: {
                status: item.status,
                durationMs: item.durationMs,
                ...(item.failureCode ? { failureCode: item.failureCode } : {}),
                ...item.metrics,
              },
            })
            await sdk?.score(span.id, item.metrics)
          } catch {
            fail()
          }
        }
      }
    },
  }
  try {
    return await work(trace)
  } catch (error) {
    status = 'failed'
    const matching = failedStages.find((entry) => entry.threw && entry.error === error)?.diagnostic
    failureCode = matching?.failureCode || discoveryFailureCode(error)
    failureStage = matching?.stage
    throw error
  } finally {
    finished = true
    const diagnostic: Omit<DiscoveryDiagnostics, 'exportState' | 'stages'> = {
      traceId,
      ...(sdk?.rootSpanId ? { rootSpanId: sdk.rootSpanId } : {}),
      operation: safeOperation,
      ...(synthetic ? { synthetic: true as const } : {}),
      startedAt,
      finishedAt: new Date().toISOString(),
      durationMs: duration(startTime),
      status,
      ...(failureCode ? { failureCode } : {}),
      ...(failureStage ? { failureStage } : {}),
      droppedStages,
    }
    await sdk?.finish(diagnostic).catch(fail)
    try {
      onComplete?.({
        ...diagnostic,
        exportState: exportFailed ? 'failed' : sdk ? 'flushed' : 'local',
        stages: stages.map((item) => ({ ...item, metrics: { ...item.metrics } })),
      })
    } catch {
      // Diagnostic persistence must not replace the application result or exception.
    }
  }
}
