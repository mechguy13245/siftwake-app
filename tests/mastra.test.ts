import assert from 'node:assert/strict'
import { beforeEach, afterEach, mock, test } from 'node:test'
import { withResearchTrace } from '../lib/mastra'

const metrics = { citationCoverage: 1, classifiedShare: 0.82, counterpointShare: 0.25, validation: 1 }
const privateValue = 'workspace-44-confidential'
const requests: { url: string; body: string }[] = []
let response: number

afterEach(() => mock.restoreAll())

beforeEach(() => {
  requests.length = 0
  response = 200
  process.env.MASTRA_PLATFORM_ACCESS_TOKEN = 'placeholder-only'
  process.env.MASTRA_PROJECT_ID = 'fixture'
  process.env.MASTRA_PLATFORM_OBSERVABILITY_ENDPOINT = 'https://invalid.example'
  mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push({ url: String(url), body: String(init.body) })
    return new Response('mock response', { status: response })
  })
})

async function run() {
  return withResearchTrace(async (stage, score) => {
    const result = await stage('analysis', async () => ({ workspace: privateValue }))
    await stage('validation', () => assert.equal(result.workspace, privateValue))
    const withExtraData = { ...metrics, privateNote: privateValue }
    await stage('evaluation', () => score(withExtraData))
    return result
  })
}

test('Mastra keeps traces local without both settings and assigns distinct trace IDs', async () => {
  delete process.env.MASTRA_PLATFORM_ACCESS_TOKEN
  const first = await run()
  assert.equal(first.exportState, 'local')
  assert.match(first.traceId, /^[a-f\d]{32}$/)
  process.env.MASTRA_PLATFORM_ACCESS_TOKEN = 'placeholder-only'
  delete process.env.MASTRA_PROJECT_ID
  const second = await run()
  assert.equal(second.exportState, 'local')
  assert.notEqual(first.traceId, second.traceId)
  assert.equal(requests.length, 0)
})

test('Mastra batches the root, stage spans and four aggregate scores without caller content', async () => {
  const result = await run()
  assert.equal(result.exportState, 'flushed')
  assert.equal(result.value.workspace, privateValue)
  assert.equal(requests.length, 2)
  for (const { url, body } of requests) {
    assert.match(url, /^https:\/\/observability\.mastra\.ai\/projects\/fixture\/ai\/(spans|scores)\/publish$/)
    assert.ok(!body.includes(privateValue))
    assert.ok(!body.includes('placeholder-only'))
  }
  const batches = requests.map((r) => JSON.parse(r.body))
  const spans = batches.flatMap((r) => r.spans ?? [])
  const scores = batches.flatMap((r) => r.scores ?? [])
  assert.deepEqual(spans.map((s) => s.name).sort(), ['analysis', 'evaluation', 'research', 'validation'])
  const root = spans.find((s) => s.isRootSpan)
  assert.equal(root.name, 'research')
  for (const span of spans) {
    assert.equal(span.traceId, result.traceId)
    assert.equal(span.serviceName, 'helion-intel')
    assert.ok(span.endTime)
    assert.equal(span.input, undefined)
    assert.equal(span.output, undefined)
    if (!span.isRootSpan) assert.equal(span.parentSpanId, root.spanId)
  }
  assert.equal(scores.length, 4)
  assert.deepEqual(Object.fromEntries(scores.map((s) => [s.scorerId, s.score])), metrics)
  for (const score of scores) {
    assert.equal(score.traceId, result.traceId)
    assert.equal(score.spanId, root.spanId)
    assert.equal(score.correlationContext.serviceName, 'helion-intel')
  }
})

test('Mastra setup, authentication, quota and transport failures leave the application result intact', async () => {
  for (const status of [401, 402, 503]) {
    response = status
    const result = await run()
    assert.equal(result.exportState, 'failed')
    assert.equal(result.value.workspace, privateValue)
  }
  process.env.MASTRA_PROJECT_ID = 'bad/project'
  let count = 0
  const result = await withResearchTrace(async (stage) => stage('analysis', () => ++count))
  assert.equal(result.exportState, 'failed')
  assert.equal(result.value, 1)
  assert.equal(count, 1)
})

test('a failed validation is counted without forwarding the exception or rerunning the work', async () => {
  const error = new Error(privateValue)
  let count = 0
  await assert.rejects(
    withResearchTrace(async (stage) =>
      stage('validation', () => {
        count++
        throw error
      }),
    ),
    (e) => e === error,
  )
  assert.equal(count, 1)
  assert.ok(!JSON.stringify(requests).includes(privateValue))
  const scores = requests.flatMap((r) => JSON.parse(r.body).scores ?? [])
  assert.deepEqual(
    scores.map((s) => [s.scorerId, s.score]),
    [['validation', 0]],
  )
})
