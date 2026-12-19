import test from 'node:test'
import assert from 'node:assert/strict'
import {
  assessDiscoveryReport,
  discoveryEvaluationCases,
  discoveryEvaluationMetrics,
  primaryDiscoveryEvaluationCases,
  evaluateDiscoveryCase,
  offlineEvaluationServices,
  runDiscoveryEvaluations,
  type DiscoveryEvaluationCase,
  type DiscoveryReport,
  type EvaluationServices,
} from '../lib/discovery/evaluation'
import { SiteReadError, type SitePage } from '../lib/discovery/site'
import { CompetitorResearchError } from '../lib/discovery/intelligence'

const selected = (id: string) => discoveryEvaluationCases.find((item) => item.id === id)!
const signal = () => new AbortController().signal
async function reportFor(id = 'wave') {
  const fixture = offlineEvaluationServices(selected(id))
  return fixture.research({} as SitePage, signal())
}
async function pageFor(id = 'wave') {
  return offlineEvaluationServices(selected(id)).read(selected(id).input!, signal())
}
function never(): never {
  throw new Error('No network or provider should be contacted.')
}

test('trace scores preserve recorded checks and do not invent failures for missing checks', () => {
  assert.deepEqual(discoveryEvaluationMetrics([]), {})
  assert.deepEqual(
    discoveryEvaluationMetrics([
      { id: 'identity', passed: true, detail: 'Recorded pass.' },
      { id: 'competitor-count', passed: false, detail: 'Recorded partial count.' },
      { id: 'unsupported-custom-check', passed: true, detail: 'Not exported.' },
    ]),
    { identity: 1, 'competitor-count': 0 },
  )
})

test('the primary matrix contains six exact user products, schedule regression, and twenty sourced YC products', () => {
  assert.equal(primaryDiscoveryEvaluationCases.length, 27)
  assert.equal(new Set(primaryDiscoveryEvaluationCases.map((item) => item.id)).size, 27)
  assert.deepEqual(
    primaryDiscoveryEvaluationCases
      .filter((item) => item.suite !== 'yc')
      .map((item) => item.id)
      .sort(),
    ['buttercut', 'frnd', 'heyaway', 'runable', 'scalio', 'schedule', 'seekho'],
  )
  const yc = primaryDiscoveryEvaluationCases.filter((item) => item.suite === 'yc')
  assert.equal(yc.length, 20)
  assert.ok(yc.every((item) => item.ycProfile?.startsWith('https://www.ycombinator.com/companies/')))
  assert.ok(yc.every((item) => item.categoryGroups.length >= 2 && item.candidates.length >= 3))
  assert.ok(!primaryDiscoveryEvaluationCases.some((item) => item.id === 'frienddoc'))
})

test('offline fixtures cover diverse markets with zero provider calls and keep blocked outcomes separate', async () => {
  const results = await runDiscoveryEvaluations(primaryDiscoveryEvaluationCases, offlineEvaluationServices, {
    concurrency: 2,
  })
  assert.equal(results.filter((item) => item.status === 'passed').length, 26)
  assert.equal(results.find((item) => item.id === 'schedule')?.status, 'blocked')
  assert.equal(
    results.reduce((sum, item) => sum + item.providerCalls, 0),
    0,
  )
  const categories = new Set(
    results.filter((item) => item.report).map((item) => item.report!.profile.category),
  )
  assert.equal(categories.size, 26)
  assert.match(results.find((item) => item.id === 'benchling')!.report!.profile.category, /Biotech/)
  assert.match(results.find((item) => item.id === 'meesho')!.report!.profile.category, /commerce/)
})

test('a cited video-editing response cannot pass an accounting evaluation even with the right target name', async () => {
  const report = await reportFor('buttercut')
  report.profile.name = 'Wave'
  report.profile.url = selected('wave').input!
  report.profile.citations = [{ url: report.profile.url, title: 'Wave' }]
  report.observations = []
  const result = assessDiscoveryReport(selected('wave'), report)
  assert.equal(result.passed, false)
  const failures = result.checks.filter((item) => !item.passed).map((item) => item.id)
  for (const expected of ['category', 'audience', 'relevance', 'market-anchors'])
    assert.ok(failures.includes(expected))
  assert.equal(result.checks.find((item) => item.id === 'official-citations')?.passed, true)
})

test('official citations, distinct alternatives, target evidence and claim attribution are independently checked', async () => {
  const changes: [string, (report: DiscoveryReport) => void][] = [
    [
      'official-citations',
      (report) => {
        report.competitors[0].citations = [{ url: 'https://www.xero.com.evil.example/', title: 'Lookalike' }]
      },
    ],
    [
      'public-urls',
      (report) => {
        report.competitors[0].url = 'https://127.0.0.1/private'
      },
    ],
    [
      'distinct-products',
      (report) => {
        report.competitors[1] = structuredClone(report.competitors[0])
      },
    ],
    [
      'target-citations',
      (report) => {
        report.profile.citations = []
      },
    ],
    [
      'identity',
      (report) => {
        report.profile.name = 'Different company'
      },
    ],
    [
      'target-url',
      (report) => {
        report.profile.url = 'https://other.example/'
      },
    ],
    [
      'relevance',
      (report) => {
        report.competitors[0].reason = 'This product is popular and has many features.'
      },
    ],
    [
      'observation-sources',
      (report) => {
        report.observations[0].url = 'https://unrelated.example/'
      },
    ],
    [
      'claim-attribution',
      (report) => {
        report.observations[0].detail = 'Customers all love this product and it guarantees success.'
      },
    ],
  ]
  for (const [id, mutate] of changes) {
    const report = await reportFor()
    mutate(report)
    const result = assessDiscoveryReport(selected('wave'), report)
    assert.equal(result.checks.find((item) => item.id === id)?.passed, false, id)
    assert.equal(result.passed, false)
  }
})

test('an honest two-competitor result is partial, not a complete pass or an empty failure', async () => {
  const report = await reportFor()
  report.competitors = report.competitors.slice(0, 2)
  const result = await evaluateDiscoveryCase(selected('wave'), {
    read: () => pageFor(),
    research: async () => report,
  })
  assert.equal(result.status, 'partial')
  assert.deepEqual(
    result.checks.filter((item) => !item.passed).map((item) => item.id),
    ['competitor-count'],
  )
  assert.equal(result.report?.competitors.length, 2)
})

test('general morphology and category synonyms do not cause lexical false negatives', async () => {
  const analytics = await reportFor('posthog')
  analytics.profile.audience = 'Product engineers, product managers and founders'
  assert.equal(
    assessDiscoveryReport(selected('posthog'), analytics).checks.find((item) => item.id === 'audience')
      ?.passed,
    true,
  )
  const automation = await reportFor('zapier')
  automation.competitors[0].reason = 'Enterprise iPaaS connects apps, data and agents for business teams.'
  assert.equal(
    assessDiscoveryReport(selected('zapier'), automation).checks.find((item) => item.id === 'relevance')
      ?.passed,
    true,
  )
  const language = await reportFor('speak')
  language.profile.audience = 'English speakers learning French and Spanish'
  assert.equal(
    assessDiscoveryReport(selected('speak'), language).checks.find((item) => item.id === 'audience')?.passed,
    true,
  )
  const shopping = await reportFor('meesho')
  shopping.profile.category = 'Online fashion and general-merchandise marketplace'
  shopping.profile.summary = 'An online destination for clothes and home goods.'
  assert.equal(
    assessDiscoveryReport(selected('meesho'), shopping).checks.find((item) => item.id === 'category')?.passed,
    true,
  )
  const logistics = await reportFor('flexport')
  logistics.competitors[0].reason =
    'Provides ocean forwarding software with carrier connectivity and real-time shipment tracking.'
  assert.equal(
    assessDiscoveryReport(selected('flexport'), logistics).checks.find((item) => item.id === 'relevance')
      ?.passed,
    true,
  )
})

test('blocked direct reads can pass only through a correctly grounded fallback report', async () => {
  let calls = 0
  const fixture = offlineEvaluationServices(selected('khan'))
  const result = await evaluateDiscoveryCase(selected('khan'), {
    read: fixture.read,
    research: never,
    async researchUrl(input) {
      assert.equal(input, selected('khan').input)
      calls++
      return fixture.researchUrl!(input, signal())
    },
    providerCalls: () => calls,
  })
  assert.equal(result.readerOutcome, 'unreadable')
  assert.equal(result.path, 'search-fallback')
  assert.equal(result.status, 'passed')
  assert.equal(result.providerCalls, 1)
  assert.equal(result.researchAttempts, 1)

  const wrong = await evaluateDiscoveryCase(selected('khan'), {
    read: fixture.read,
    research: never,
    researchUrl: () => reportFor('buttercut'),
  })
  assert.equal(wrong.status, 'failed')
})

test('unknown names and unverified domains are never silently assigned another product identity', async () => {
  const ambiguous: DiscoveryEvaluationCase = {
    ...selected('schedule'),
    id: 'ambiguous-fixture',
    input: undefined,
    identity: 'ambiguous',
  }
  const result = await evaluateDiscoveryCase(ambiguous, { read: never, research: never, researchUrl: never })
  assert.equal(result.status, 'ambiguous')
  assert.equal(result.readerOutcome, 'not-attempted')
  assert.equal(result.researchAttempts, 0)
  const unresolved = await evaluateDiscoveryCase(selected('schedule'), {
    read: async () => {
      throw new SiteReadError('The website blocks automated access.')
    },
    research: never,
    researchUrl: () => reportFor('cal'),
  })
  assert.equal(unresolved.status, 'unverified')
})

test('parked and unsafe domains stop before any provider request', async () => {
  const page = await pageFor()
  page.title = 'This domain is for sale'
  page.text = 'Buy this domain to build your own business website.'
  const parked = await evaluateDiscoveryCase(selected('wave'), {
    read: async () => page,
    research: never,
    researchUrl: never,
  })
  assert.equal(parked.status, 'parked')
  assert.equal(parked.researchAttempts, 0)
  const unsafe = await evaluateDiscoveryCase(
    { ...selected('wave'), input: 'https://127.0.0.1/' },
    {
      read: never,
      research: never,
      researchUrl: never,
    },
  )
  assert.equal(unsafe.status, 'unreachable')
  assert.equal(unsafe.researchAttempts, 0)
})

test('timeouts abort work, remain bounded and cannot mutate a returned report later', async () => {
  let complete!: (report: DiscoveryReport) => void
  let requestSignal: AbortSignal | undefined
  const result = await evaluateDiscoveryCase(
    selected('wave'),
    {
      read: () => pageFor(),
      research: async (_page, currentSignal) => {
        requestSignal = currentSignal
        return new Promise<DiscoveryReport>((resolve) => {
          complete = resolve
        })
      },
    },
    { deadlineMs: 10 },
  )
  assert.equal(result.status, 'timeout')
  assert.equal(requestSignal?.aborted, true)
  assert.ok(result.latencyMs < 1000)
  const before = JSON.stringify(result)
  complete(await reportFor())
  await new Promise<void>((resolve) => setImmediate(resolve))
  assert.equal(JSON.stringify(result), before)
})

test('errors expose fixed safe summaries without raw messages, keys or stacks', async () => {
  const secret = 'private-fixture-secret-value'
  for (const failure of [new Error(secret), new CompetitorResearchError('unavailable')]) {
    const result = await evaluateDiscoveryCase(selected('wave'), {
      read: () => pageFor(),
      research: async () => {
        throw failure
      },
    })
    assert.equal(result.status, 'provider-error')
    assert.doesNotMatch(JSON.stringify(result), /private-fixture-secret-value|stack|Bearer/)
  }
  const blocked = await evaluateDiscoveryCase(selected('wave'), {
    read: async () => {
      throw new SiteReadError('Automated access blocked: ' + secret)
    },
    research: never,
  })
  assert.equal(blocked.status, 'blocked')
  assert.doesNotMatch(JSON.stringify(blocked), /private-fixture-secret-value/)
})

test('a timeout awaits trace finalization and returns its completed diagnostic receipt', async () => {
  let finalized = false
  let readerAborted = false
  const receipt = {
    traceId: 'offline-timeout-trace',
    operation: 'discovery' as const,
    startedAt: '2026-12-19T12:00:00.000Z',
    finishedAt: '2026-12-19T12:00:00.010Z',
    durationMs: 10,
    status: 'failed' as const,
    failureCode: 'provider_timeout' as const,
    exportState: 'local' as const,
    droppedStages: 0,
    stages: [],
  }
  const result = await evaluateDiscoveryCase(
    selected('wave'),
    {
      read: async (_input, currentSignal) =>
        new Promise<SitePage>((_resolve, reject) => {
          currentSignal.addEventListener(
            'abort',
            () => {
              readerAborted = true
              reject(new SiteReadError('The request was cancelled.'))
            },
            { once: true },
          )
        }),
      research: never,
      async traced(work) {
        try {
          await work()
        } finally {
          await new Promise<void>((resolve) => setTimeout(resolve, 5))
          finalized = true
        }
      },
      diagnostics: () => (finalized ? { trace: receipt } : {}),
    },
    { deadlineMs: 10 },
  )
  assert.equal(result.status, 'timeout')
  assert.equal(readerAborted, true)
  assert.equal(finalized, true)
  assert.deepEqual(result.trace, receipt)
  assert.equal(result.researchAttempts, 0)
})

test('the runner enforces its case budget and two-case concurrency limit while preserving input order', async () => {
  await assert.rejects(
    () =>
      runDiscoveryEvaluations(
        [...primaryDiscoveryEvaluationCases, selected('linear')],
        offlineEvaluationServices,
      ),
    /27/,
  )
  await assert.rejects(
    () => runDiscoveryEvaluations([selected('wave'), selected('wave')], offlineEvaluationServices),
    /unique/,
  )
  let active = 0,
    maximum = 0
  const cases = ['wave', 'linear', 'cal', 'tldv'].map(selected)
  const results = await runDiscoveryEvaluations(
    cases,
    (item): EvaluationServices => {
      const fixture = offlineEvaluationServices(item)
      return {
        ...fixture,
        async read(input, currentSignal) {
          active++
          maximum = Math.max(maximum, active)
          await new Promise<void>((resolve) => setTimeout(resolve, 5))
          active--
          return fixture.read(input, currentSignal)
        },
      }
    },
    { concurrency: 100 },
  )
  assert.equal(maximum, 2)
  assert.deepEqual(
    results.map((item) => item.id),
    cases.map((item) => item.id),
  )
})

test('trace hooks wrap both reading and research and retain only supplied safe diagnostics', async () => {
  const events: string[] = []
  const fixture = offlineEvaluationServices(selected('wave'))
  const result = await evaluateDiscoveryCase(selected('wave'), {
    ...fixture,
    async traced(work) {
      events.push('start')
      await work()
      events.push('finish')
    },
    async read(input, currentSignal) {
      events.push('read')
      return fixture.read(input, currentSignal)
    },
    async research(page, currentSignal) {
      events.push('research')
      return fixture.research(page, currentSignal)
    },
    outcome(status) {
      events.push(status)
    },
  })
  assert.equal(result.status, 'passed')
  assert.deepEqual(events, ['start', 'read', 'research', 'passed', 'finish'])
})
