import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import {
  discoveryFailureCode,
  publishDiscoveryEvaluation,
  withDiscoveryTrace,
  type DiscoveryDiagnostics,
  type DiscoveryEvaluationMetrics,
  type DiscoveryMetrics,
  type DiscoveryStage,
} from '../lib/mastra/discovery'

const privateValue = 'private-product-name-url-prompt-and-provider-error'
const envNames = [
  'MASTRA_PLATFORM_ACCESS_TOKEN',
  'MASTRA_PROJECT_ID',
  'MASTRA_PLATFORM_OBSERVABILITY_ENDPOINT',
]
const originalEnv = new Map(envNames.map((name) => [name, process.env[name]]))
const requests: { url: string; body: string }[] = []
let responseStatus = 200

beforeEach(() => {
  requests.length = 0
  responseStatus = 200
  process.env.MASTRA_PLATFORM_ACCESS_TOKEN = 'test-token-never-exported'
  process.env.MASTRA_PROJECT_ID = 'fixture'
  process.env.MASTRA_PLATFORM_OBSERVABILITY_ENDPOINT = 'https://untrusted.example/'
  mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    requests.push({ url: String(url), body: String(options.body) })
    return new Response(privateValue, { status: responseStatus })
  })
})

afterEach(() => {
  mock.restoreAll()
  for (const [name, value] of originalEnv)
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
})

function published() {
  const batches = requests.map((request) => JSON.parse(request.body))
  return {
    spans: batches.flatMap((batch) => batch.spans || []),
    scores: batches.flatMap((batch) => batch.scores || []),
  }
}

test('independent rubric scores attach only safe measurements to the original trace and span', async () => {
  const traceId = 'a'.repeat(32)
  const spanId = 'b'.repeat(16)
  const metrics = Object.defineProperty(
    { identity: 1, category: 0, relevance: 0.5, 'market-anchors': -1, 'target-url': NaN, privateValue },
    'audience',
    {
      get() {
        throw new Error(privateValue)
      },
    },
  ) as DiscoveryEvaluationMetrics
  assert.deepEqual(await publishDiscoveryEvaluation(traceId, spanId, metrics), {
    exportState: 'flushed',
    scoreCount: 3,
  })
  const { spans, scores } = published()
  assert.equal(spans.length, 0)
  assert.deepEqual(Object.fromEntries(scores.map((score) => [score.scorerId, score.score])), {
    'discovery.evaluation.identity': 1,
    'discovery.evaluation.category': 0,
    'discovery.evaluation.relevance': 0.5,
  })
  assert.ok(scores.every((score) => score.traceId === traceId && score.spanId === spanId))
  assert.ok(!JSON.stringify(requests).includes(privateValue))
  assert.ok(!JSON.stringify(requests).includes('test-token-never-exported'))
  assert.ok(
    requests.every(
      (request) => request.url === 'https://observability.mastra.ai/projects/fixture/ai/scores/publish',
    ),
  )
  const count = requests.length
  assert.deepEqual(await publishDiscoveryEvaluation(privateValue, spanId, { identity: 1 }), {
    exportState: 'failed',
    scoreCount: 0,
  })
  assert.deepEqual(await publishDiscoveryEvaluation(traceId, spanId, {}), {
    exportState: 'skipped',
    scoreCount: 0,
  })
  assert.equal(requests.length, count)
  delete process.env.MASTRA_PROJECT_ID
  assert.deepEqual(await publishDiscoveryEvaluation(traceId, spanId, { identity: 0 }), {
    exportState: 'local',
    scoreCount: 1,
  })
  assert.equal(requests.length, count)
  process.env.MASTRA_PROJECT_ID = 'fixture'
  responseStatus = 401
  assert.deepEqual(await publishDiscoveryEvaluation(traceId, spanId, { identity: 0 }), {
    exportState: 'failed',
    scoreCount: 1,
  })
})

test('discovery diagnostics remain local without both observability settings and preserve work results', async () => {
  delete process.env.MASTRA_PLATFORM_ACCESS_TOKEN
  const diagnostics: DiscoveryDiagnostics[] = []
  const value = await withDiscoveryTrace(
    'discovery',
    async (trace) => {
      return trace.stage('target_read', (stage) => {
        stage.metrics({ pageCount: 1 })
        return { privateValue }
      })
    },
    (diagnostic) => diagnostics.push(diagnostic),
  )
  process.env.MASTRA_PLATFORM_ACCESS_TOKEN = 'test-token-never-exported'
  delete process.env.MASTRA_PROJECT_ID
  await withDiscoveryTrace(
    'monitoring',
    (trace) => trace.stage('monitoring_read', () => 1),
    (diagnostic) => diagnostics.push(diagnostic),
  )
  assert.deepEqual(value, { privateValue })
  assert.equal(requests.length, 0)
  assert.notEqual(diagnostics[0].traceId, diagnostics[1].traceId)
  for (const diagnostic of diagnostics) {
    assert.match(diagnostic.traceId, /^[a-f\d]{32}$/)
    assert.equal(diagnostic.exportState, 'local')
    assert.equal(diagnostic.status, 'success')
    assert.ok(diagnostic.durationMs >= 0)
    assert.equal(diagnostic.stages.length, 1)
    assert.ok(!JSON.stringify(diagnostic).includes(privateValue))
  }
})

test('cloud traces carry bounded numeric usage and scores without caller payloads or endpoint overrides', async () => {
  let diagnostic!: DiscoveryDiagnostics
  const result = await withDiscoveryTrace(
    'discovery',
    async (trace) => {
      await trace.stage('provider_request', (stage) => {
        stage.metrics({
          inputTokens: 1200,
          outputTokens: 250,
          webSearchRequests: 2,
          providerAttempts: 1,
          httpStatus: 200,
        })
        return { text: privateValue, headers: { authorization: privateValue } }
      })
      await trace.stage('report_validation', (stage) => {
        stage.metrics({
          candidateCount: 4,
          acceptedCount: 3,
          rejectedCount: 1,
          citationCount: 5,
          groundingScore: 0.75,
          targetEvidenceScore: 1,
          privateValue,
        } as DiscoveryMetrics)
        stage.metrics({
          outputTokens: -1,
          responseBytes: Infinity,
          candidateCount: 1001,
          targetEvidenceScore: NaN,
          httpStatus: 99,
        })
      })
      return privateValue
    },
    (value) => {
      diagnostic = value
    },
  )
  assert.equal(result, privateValue)
  assert.equal(diagnostic.exportState, 'flushed')
  assert.equal(diagnostic.stages[1].metrics.candidateCount, 4)
  assert.equal(diagnostic.stages[1].metrics.targetEvidenceScore, 1)
  assert.equal(diagnostic.stages[1].metrics.responseBytes, undefined)
  const { spans, scores } = published()
  assert.equal(diagnostic.rootSpanId, spans.find((span) => span.isRootSpan).spanId)
  assert.deepEqual(spans.map((span) => span.name).sort(), [
    'competitor-discovery',
    'provider_request',
    'report_validation',
  ])
  for (const span of spans) {
    assert.equal(span.traceId, diagnostic.traceId)
    assert.equal(span.serviceName, 'helion-intel')
    assert.equal(span.input, undefined)
    assert.equal(span.output, undefined)
    assert.equal(span.errorInfo, undefined)
    assert.ok(span.endTime)
  }
  assert.deepEqual(Object.fromEntries(scores.map((score) => [score.scorerId, score.score])), {
    'discovery.groundingScore': 0.75,
    'discovery.targetEvidenceScore': 1,
  })
  for (const request of requests) {
    assert.match(
      request.url,
      /^https:\/\/observability\.mastra\.ai\/projects\/fixture\/ai\/(spans|scores)\/publish$/,
    )
    assert.ok(!request.body.includes(privateValue))
    assert.ok(!request.body.includes('test-token-never-exported'))
  }
  assert.ok(!JSON.stringify(diagnostic).includes(privateValue))
})

test('failed discovery preserves exception identity and records the exact safe stage and reason before throwing', async () => {
  const error = Object.assign(new Error(privateValue), {
    code: 'invalid_response',
    diagnostics: { reason: 'profile_unverified', rawOutput: privateValue },
  })
  let diagnostic!: DiscoveryDiagnostics
  let attempts = 0
  await assert.rejects(
    withDiscoveryTrace(
      'discovery',
      async (trace) => {
        await trace.stage('target_read', () => ({ text: privateValue }))
        await trace.stage('report_validation', (stage) => {
          attempts++
          stage.metrics({ candidateCount: 4, acceptedCount: 0, groundingScore: 0 })
          throw error
        })
      },
      (value) => {
        diagnostic = value
      },
    ),
    (received) => received === error,
  )
  assert.equal(attempts, 1)
  assert.equal(diagnostic.status, 'failed')
  assert.equal(diagnostic.failureStage, 'report_validation')
  assert.equal(diagnostic.failureCode, 'profile_unverified')
  assert.equal(diagnostic.exportState, 'flushed')
  const { spans } = published()
  const root = spans.find((span) => span.isRootSpan)
  const stage = spans.find((span) => span.name === 'report_validation')
  assert.equal(root.outcome, 'error')
  assert.equal(stage.outcome, 'error')
  assert.equal(stage.stopReason, 'profile_unverified')
  assert.ok(!JSON.stringify(requests).includes(privateValue))
  assert.ok(!JSON.stringify(diagnostic).includes(privateValue))
})

test('caught page failures remain in partial monitoring diagnostics without copying messages', async () => {
  let diagnostic!: DiscoveryDiagnostics
  const value = await withDiscoveryTrace(
    'monitoring',
    async (trace) => {
      await trace
        .stage('monitoring_read', () => {
          throw new Error(privateValue)
        })
        .catch(() => {})
      await trace.stage('change_detection', (stage) =>
        stage.metrics({ pageCount: 2, failedPageCount: 1, changeCount: 0 }),
      )
      trace.outcome('partial', 'research_partial')
      return 'saved'
    },
    (item) => {
      diagnostic = item
    },
  )
  assert.equal(value, 'saved')
  assert.equal(diagnostic.status, 'partial')
  assert.equal(diagnostic.failureStage, 'monitoring_read')
  assert.equal(diagnostic.stages[0].failureCode, 'read_failed')
  assert.equal(published().spans.find((span) => span.isRootSpan).name, 'competitor-monitoring')
  assert.ok(!JSON.stringify(requests).includes(privateValue))
})

test('aggregate page failures retain useful results and expose the safe stage reason', async () => {
  let diagnostic!: DiscoveryDiagnostics
  const result = await withDiscoveryTrace(
    'monitoring',
    async (trace) => {
      const pages = await trace.stage('monitoring_read', (stage) => {
        stage.metrics({ pageCount: 2, failedPageCount: 1 })
        stage.failed(privateValue as never)
        stage.failed('read_failed')
        return ['page-one', 'page-two']
      })
      await trace.stage('change_detection', (stage) => stage.metrics({ changeCount: 1 }))
      trace.outcome('partial', 'read_failed')
      return pages
    },
    (item) => {
      diagnostic = item
    },
  )
  assert.deepEqual(result, ['page-one', 'page-two'])
  assert.equal(diagnostic.status, 'partial')
  assert.equal(diagnostic.failureCode, 'read_failed')
  assert.equal(diagnostic.failureStage, 'monitoring_read')
  assert.equal(diagnostic.stages[0].status, 'failed')
  assert.equal(diagnostic.stages[0].failureCode, 'read_failed')
  assert.deepEqual(diagnostic.stages[0].metrics, { pageCount: 2, failedPageCount: 1 })
  const span = published().spans.find((item) => item.name === 'monitoring_read')
  assert.equal(span.outcome, 'error')
  assert.equal(span.stopReason, 'read_failed')
  assert.ok(!JSON.stringify(requests).includes(privateValue))
  assert.ok(!JSON.stringify(diagnostic).includes(privateValue))
})

test('domain validation exports only fixed stage labels and numeric candidate counts', async () => {
  let diagnostic!: DiscoveryDiagnostics
  const result = await withDiscoveryTrace(
    'discovery',
    (trace) =>
      trace.stage('domain_validation', (stage) => {
        stage.metrics({
          candidateCount: 4,
          acceptedCount: 3,
          rejectedCount: 1,
          privateValue,
        } as DiscoveryMetrics)
        return { privateValue }
      }),
    (item) => {
      diagnostic = item
    },
  )
  assert.deepEqual(result, { privateValue })
  assert.deepEqual(diagnostic.stages[0].metrics, { candidateCount: 4, acceptedCount: 3, rejectedCount: 1 })
  assert.equal(diagnostic.stages[0].stage, 'domain_validation')
  const span = published().spans.find((item) => item.name === 'domain_validation')
  assert.equal(span.outcome, 'success')
  assert.equal(span.metadata.rejectedCount, 1)
  assert.ok(!JSON.stringify(requests).includes(privateValue))
  assert.ok(!JSON.stringify(diagnostic).includes(privateValue))
})

test('trace size is bounded and unknown labels, codes and metric getters cannot leak or block work', async () => {
  let diagnostic!: DiscoveryDiagnostics
  let executed = 0
  await withDiscoveryTrace(
    'discovery',
    async (trace) => {
      for (let i = 0; i < 50; i++)
        await trace.stage(privateValue as DiscoveryStage, (stage) => {
          executed++
          const metrics = Object.defineProperty({ candidateCount: 2 }, 'groundingScore', {
            get() {
              throw new Error(privateValue)
            },
          })
          stage.metrics(metrics)
        })
      trace.outcome('partial', privateValue as never)
    },
    (item) => {
      diagnostic = item
    },
  )
  assert.equal(executed, 50)
  assert.equal(diagnostic.stages.length, 32)
  assert.equal(diagnostic.droppedStages, 18)
  assert.equal(published().spans.length, 33)
  assert.ok(diagnostic.stages.every((stage) => stage.stage === 'unknown_stage'))
  assert.equal(diagnostic.failureCode, undefined)
  assert.ok(!JSON.stringify(requests).includes(privateValue))
  assert.ok(!JSON.stringify(diagnostic).includes(privateValue))
  assert.equal(discoveryFailureCode({ code: privateValue, message: privateValue }), 'internal_error')
  assert.equal(
    discoveryFailureCode(
      {
        get diagnostics() {
          throw new Error(privateValue)
        },
      },
      'read_failed',
    ),
    'read_failed',
  )
})

test('a caught final failure identifies its matching stage instead of an earlier recovered read', async () => {
  delete process.env.MASTRA_PLATFORM_ACCESS_TOKEN
  let diagnostic!: DiscoveryDiagnostics
  await withDiscoveryTrace(
    'discovery',
    async (trace) => {
      await trace
        .stage('target_read', () => {
          throw new Error(privateValue)
        })
        .catch(() => {})
      await trace
        .stage('report_validation', () => {
          throw Object.assign(new Error(privateValue), { diagnostics: { reason: 'target_unverified' } })
        })
        .catch(() => {})
      trace.outcome('failed', 'target_unverified')
    },
    (item) => {
      diagnostic = item
    },
  )
  assert.equal(diagnostic.failureStage, 'report_validation')
  assert.equal(diagnostic.failureCode, 'target_unverified')
  await withDiscoveryTrace(
    'discovery',
    async (trace) => {
      await trace
        .stage('provider_request', () => {
          throw { code: 'timeout' }
        })
        .catch(() => {})
      await trace
        .stage('competitor_read', () => {
          throw new Error(privateValue)
        })
        .catch(() => {})
      trace.outcome('failed', 'provider_timeout')
    },
    (item) => {
      diagnostic = item
    },
  )
  assert.equal(diagnostic.failureStage, 'provider_request')
  assert.equal(diagnostic.failureCode, 'provider_timeout')
})

test('collector auth, quota, transport and setup failures never rerun or replace research', async () => {
  for (const status of [401, 402, 503]) {
    responseStatus = status
    let diagnostic!: DiscoveryDiagnostics
    let count = 0
    const value = await withDiscoveryTrace(
      'discovery',
      (trace) => trace.stage('target_read', () => ++count),
      (item) => {
        diagnostic = item
      },
    )
    assert.equal(value, 1)
    assert.equal(count, 1)
    assert.equal(diagnostic.status, 'success')
    assert.equal(diagnostic.exportState, 'failed')
  }
  process.env.MASTRA_PROJECT_ID = 'invalid/project'
  let diagnostic!: DiscoveryDiagnostics
  const value = await withDiscoveryTrace(
    'discovery',
    () => 7,
    (item) => {
      diagnostic = item
    },
  )
  assert.equal(value, 7)
  assert.equal(diagnostic.exportState, 'failed')
  await assert.doesNotReject(
    withDiscoveryTrace(
      'discovery',
      () => 8,
      () => {
        throw new Error(privateValue)
      },
    ),
  )
  const error = new Error(privateValue)
  await assert.rejects(
    withDiscoveryTrace(
      'discovery',
      () => {
        throw error
      },
      () => {
        throw new Error('callback error')
      },
    ),
    (received) => received === error,
  )
})
