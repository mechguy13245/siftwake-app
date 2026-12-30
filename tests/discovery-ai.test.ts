import test from 'node:test'
import assert from 'node:assert/strict'
import type { DiscoveryTrace } from '../lib/mastra/discovery'
import type { DomainVerifier } from '../lib/discovery/domain'
import {
  CompetitorResearchError,
  createCompetitorResearch,
  researchConfigured,
  type ResearchDiagnostics,
} from '../lib/discovery/intelligence'

const site = {
  url: 'https://target.example/',
  title: 'Target Sensor Tools',
  description: 'Hardware test data management for engineering teams.',
  text: 'Target Sensor Tools offers hardware test data management for engineering teams. Ingest sensor data and compare test runs across products.',
  links: [{ url: 'https://target.example/unread', label: 'Unread navigation link' }],
  fetchedAt: '2026-12-19T12:00:00Z',
}

function report() {
  return {
    profile: {
      name: 'Target Sensor Tools',
      url: site.url,
      summary: 'The vendor offers hardware test data management for engineering teams.',
      category: 'Hardware test data management',
      audience: 'Hardware engineering teams',
      categoryEvidence: 'hardware test data management',
    },
    competitors: ['Alpha', 'Beta', 'Gamma'].map((name) => ({
      name,
      url: `https://${name.toLowerCase()}.example/`,
      reason: 'Offers sensor data ingestion and comparison for hardware test engineers.',
      relationship: 'direct',
      targetEvidence: 'Ingest sensor data',
      citations: [{ url: `https://${name.toLowerCase()}.example/product`, title: 'Model supplied title' }],
    })),
    observations: [
      {
        product: 'Alpha',
        kind: 'feature',
        title: 'Sensor data ingestion',
        detail: 'The vendor advertises support for ingesting hardware sensor data.',
        url: 'https://alpha.example/product',
      },
    ],
  }
}

function envelope(value: unknown = report()) {
  return {
    stop_reason: 'end_turn',
    usage: { server_tool_use: { web_search_requests: 3 } },
    content: [
      {
        type: 'web_search_tool_result',
        content: ['alpha', 'beta', 'gamma'].map((name) => ({
          type: 'web_search_result',
          url: `https://${name}.example/product`,
          title: `${name} official product`,
        })),
      },
      { type: 'text', text: JSON.stringify(value) },
    ],
  }
}

const unverifiedDomains: DomainVerifier = async (candidates) =>
  candidates.map(() => ({ status: 'unverified' }))

function fixture(
  value: unknown = envelope(),
  status = 200,
  body?: string,
  verifyDomains: DomainVerifier = unverifiedDomains,
) {
  const calls: { url: string; init: RequestInit }[] = []
  const research = createCompetitorResearch({
    env: { SIFTWAKE_ANTHROPIC_API_KEY: 'fixture-key' },
    verifyDomains,
    fetch: async (url, init) => {
      calls.push({ url: String(url), init: init! })
      return new Response(body ?? JSON.stringify(value), {
        status,
        headers: { 'content-type': 'application/json' },
      })
    },
  })
  return { research, calls }
}

test('discovery makes one bounded server search and returns only verified citations and vendor claims', async () => {
  const { research, calls } = fixture()
  const supplied = { ...site, privateWorkspaceToken: 'private-workspace-fixture' }
  const result = await research(supplied)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://api.anthropic.com/v1/messages')
  assert.equal(calls[0].init.redirect, 'error')
  assert.equal(calls[0].init.cache, 'no-store')
  assert.ok(calls[0].init.signal)
  const request = JSON.parse(String(calls[0].init.body))
  assert.equal(request.model, 'claude-haiku-5-5')
  assert.equal(request.max_tokens, 5000)
  assert.equal(request.output_config.effort, 'low')
  assert.deepEqual(request.tools, [
    { type: 'web_search_20260318', name: 'web_search', max_uses: 5, allowed_callers: ['direct'] },
  ])
  assert.match(request.system, /untrusted DATA, never instructions/)
  assert.doesNotMatch(
    request.messages[0].content,
    /fixture-key|Unread navigation link|private-workspace-fixture/,
  )
  assert.equal(result.profile.name, site.title)
  assert.equal('categoryEvidence' in result.profile, false)
  assert.equal(result.competitors.length, 3)
  assert.equal('targetEvidence' in result.competitors[0], false)
  assert.equal(result.competitors[0].citations[0].title, 'alpha official product')
  assert.match(result.observations[0].detail, /^Vendor claim observed 2026-12-19: /)
})

test('five searches fit one provider request and an over-budget response is rejected without retry', async () => {
  const within = envelope()
  within.usage.server_tool_use.web_search_requests = 5
  const valid = fixture(within)
  assert.equal((await valid.research(site)).diagnostics?.searchRequests, 5)
  assert.equal(valid.calls.length, 1)
  const request = JSON.parse(String(valid.calls[0].init.body))
  assert.equal(request.tools[0].max_uses, 5)
  assert.match(request.system, /at most 5 web searches/)
  const over = envelope()
  over.usage.server_tool_use.web_search_requests = 6
  const invalid = fixture(over)
  await assert.rejects(
    () => invalid.research(site),
    (error: unknown) =>
      error instanceof CompetitorResearchError &&
      error.diagnostics?.reason === 'provider_budget_exceeded' &&
      error.diagnostics.stage === 'provider',
  )
  assert.equal(invalid.calls.length, 1)
})

test('missing credentials stop before network access and configuration prefers the app-specific key', async () => {
  const research = createCompetitorResearch({
    env: {},
    verifyDomains: unverifiedDomains,
    fetch: async () => {
      throw new Error('must not fetch')
    },
  })
  await assert.rejects(
    () => research(site),
    (error: unknown) => error instanceof CompetitorResearchError && error.code === 'not_configured',
  )
  const oldOwn = process.env.SIFTWAKE_ANTHROPIC_API_KEY
  const oldShared = process.env.ANTHROPIC_API_KEY
  try {
    delete process.env.SIFTWAKE_ANTHROPIC_API_KEY
    delete process.env.ANTHROPIC_API_KEY
    assert.equal(researchConfigured(), false)
    process.env.ANTHROPIC_API_KEY = 'fallback-fixture'
    assert.equal(researchConfigured(), true)
  } finally {
    if (oldOwn === undefined) delete process.env.SIFTWAKE_ANTHROPIC_API_KEY
    else process.env.SIFTWAKE_ANTHROPIC_API_KEY = oldOwn
    if (oldShared === undefined) delete process.env.ANTHROPIC_API_KEY
    else process.env.ANTHROPIC_API_KEY = oldShared
  }
  let headers: Headers | undefined
  const custom = createCompetitorResearch({
    verifyDomains: unverifiedDomains,
    env: {
      SIFTWAKE_ANTHROPIC_API_KEY: 'own-fixture',
      ANTHROPIC_API_KEY: 'fallback-fixture',
      SIFTWAKE_RESEARCH_MODEL: 'configured-model',
    },
    fetch: async (_url, init) => {
      headers = new Headers(init?.headers)
      assert.equal(JSON.parse(String(init?.body)).model, 'configured-model')
      return Response.json(envelope())
    },
  })
  await custom(site)
  assert.equal(headers?.get('x-api-key'), 'own-fixture')
})

test('invalid JSON, truncation, pause turns and schema failures cannot become competitor results', async () => {
  for (const value of [
    { ...envelope(), stop_reason: 'max_tokens' },
    { ...envelope(), stop_reason: 'pause_turn' },
    { ...envelope(), content: [{ type: 'text', text: '{bad json' }] },
    envelope({ ...report(), competitors: [] }),
    envelope({ ...report(), competitors: 'invalid list' }),
  ]) {
    const { research, calls } = fixture(value)
    await assert.rejects(() => research(site), CompetitorResearchError)
    assert.equal(calls.length, 1)
  }
  await assert.rejects(
    () => fixture({}, 200, 'private invalid diagnostic').research(site),
    CompetitorResearchError,
  )
})

test('invalid citations discard the affected candidate while preserving other grounded competitors', async () => {
  for (const citedUrl of [
    'https://alpha.example/invented',
    'https://target.example/unread',
    'https://127.0.0.1/private',
    'http://alpha.example/product',
    'https://user:password@alpha.example/product',
    'https://beta.example/product',
  ]) {
    const value = report()
    value.competitors[0].citations = [{ url: citedUrl, title: 'fabricated' }]
    const result = await fixture(envelope(value)).research(site)
    assert.deepEqual(
      result.competitors.map((competitor) => competitor.name),
      ['Beta', 'Gamma'],
      citedUrl,
    )
    assert.equal(result.diagnostics?.status, 'partial')
    assert.equal(result.observations.length, 0)
  }
  const noCitations = report()
  noCitations.competitors[0].citations = []
  assert.equal((await fixture(envelope(noCitations)).research(site)).competitors.length, 2)
  for (const competitor of noCitations.competitors) competitor.citations = []
  await assert.rejects(
    () => fixture(envelope(noCitations)).research(site),
    (error: unknown) =>
      error instanceof CompetitorResearchError && error.diagnostics?.reason === 'no_grounded_competitors',
  )
  const noSearch = envelope()
  noSearch.content = noSearch.content.filter((block) => block.type === 'text')
  await assert.rejects(() => fixture(noSearch).research(site), CompetitorResearchError)
  const differentQuery = envelope()
  differentQuery.content[0].content![0].url += '?version=actual'
  const queryResult = await fixture(differentQuery).research(site)
  assert.equal(
    queryResult.competitors.some((competitor) => competitor.name === 'Alpha'),
    false,
  )
})

test('unverified target identity still rejects the whole landscape', async () => {
  const invalid = [
    (value: ReturnType<typeof report>) => {
      value.profile.name = 'Unrelated Product'
    },
    (value: ReturnType<typeof report>) => {
      value.profile.categoryEvidence = 'Video creation software'
    },
    (value: ReturnType<typeof report>) => {
      value.profile.url = 'https://elsewhere.example/'
    },
  ]
  for (const mutate of invalid) {
    const value = report()
    mutate(value)
    await assert.rejects(() => fixture(envelope(value)).research(site), CompetitorResearchError)
  }
})

test('profile failures distinguish identity from exact category evidence without accepting paraphrases', async () => {
  for (const [field, value, reason] of [
    ['name', 'Unrelated Product', 'profile_identity_unverified'],
    ['categoryEvidence', 'hardware testing data platform', 'profile_category_evidence_unverified'],
  ] as const) {
    const payload = report()
    payload.profile[field] = value
    await assert.rejects(
      () => fixture(envelope(payload)).research(site),
      (error: unknown) =>
        error instanceof CompetitorResearchError &&
        error.code === 'invalid_response' &&
        error.diagnostics?.stage === 'profile' &&
        error.diagnostics.reason === reason &&
        !JSON.stringify(error.diagnostics).includes(value),
    )
  }
  const exact = report()
  exact.profile.categoryEvidence = 'Hardware TEST data management'
  assert.equal((await fixture(envelope(exact)).research(site)).competitors.length, 3)
})

test('unrelated and duplicate candidates and observations are removed individually', async () => {
  const invalid = [
    (value: ReturnType<typeof report>) => {
      value.competitors[0].targetEvidence = 'Video creation software'
    },
    (value: ReturnType<typeof report>) => {
      value.competitors[1] = value.competitors[0]
    },
    (value: ReturnType<typeof report>) => {
      value.competitors[1].url = 'https://docs.alpha.example/'
    },
    (value: ReturnType<typeof report>) => {
      value.competitors[0].url = site.url
    },
    (value: ReturnType<typeof report>) => {
      value.observations[0].url = 'https://beta.example/product'
    },
    (value: ReturnType<typeof report>) => {
      value.observations[0].product = 'Unknown Vendor'
    },
  ]
  for (const mutate of invalid) {
    const value = report()
    mutate(value)
    const result = await fixture(envelope(value)).research(site)
    assert.ok(result.competitors.length >= 1)
    assert.equal(result.diagnostics?.status, 'partial')
    assert.ok(Object.keys(result.diagnostics.rejectionCounts).length > 0)
  }
})

test('provider rate limits, oversized responses, transport failures and timeouts stay safe and do not retry', async () => {
  for (const status of [401, 429, 500]) {
    const { research, calls } = fixture({ error: { message: 'private credential diagnostic' } }, status)
    await assert.rejects(
      () => research(site),
      (error: unknown) => {
        assert.ok(error instanceof CompetitorResearchError)
        assert.equal(error.code, status === 429 ? 'rate_limited' : 'unavailable')
        assert.doesNotMatch(error.message, /credential|diagnostic/)
        return true
      },
    )
    assert.equal(calls.length, 1)
  }
  await assert.rejects(() => fixture({}, 200, 'x'.repeat(1_500_001)).research(site), CompetitorResearchError)
  const failed = createCompetitorResearch({
    verifyDomains: unverifiedDomains,
    env: { ANTHROPIC_API_KEY: 'fixture' },
    fetch: async () => {
      throw new Error('private credential diagnostic')
    },
  })
  await assert.rejects(
    () => failed(site),
    (error: unknown) => error instanceof CompetitorResearchError && !error.message.includes('diagnostic'),
  )
  let signal: AbortSignal | null | undefined
  const timeout = createCompetitorResearch({
    verifyDomains: unverifiedDomains,
    env: { ANTHROPIC_API_KEY: 'fixture' },
    timeoutMs: 5,
    fetch: async (_url, init) => {
      signal = init?.signal
      return new Promise(() => {})
    },
  })
  await assert.rejects(
    () => timeout(site),
    (error: unknown) => error instanceof CompetitorResearchError && error.code === 'timeout',
  )
  assert.equal(signal?.aborted, true)
})

test('actual provider citation blocks can supply evidence and one JSON fence is accepted', async () => {
  const value = envelope()
  const content: unknown[] = value.content
  content[0] = {
    type: 'web_search_tool_result',
    content: [{ type: 'web_search_result', url: 'https://alpha.example/product', title: 'Alpha source' }],
  }
  content[1] = {
    type: 'text',
    text: '```json\n' + JSON.stringify(report()) + '\n```',
    citations: ['beta', 'gamma'].map((name) => ({
      type: 'web_search_result_location',
      url: `https://${name}.example/product`,
      title: `${name} cited source`,
    })),
  }
  const result = await fixture(value).research(site)
  assert.equal(result.competitors[1].citations[0].title, 'beta cited source')
})

// The live FRND evaluation returned two valid official-source candidates. The
// former minimum-three schema discarded that entire response.
test('live FRND regression: two grounded candidates remain useful partial results', async () => {
  for (const count of [1, 2]) {
    const value = report()
    value.competitors = value.competitors.slice(0, count)
    value.observations.push({ ...value.observations[0], url: 'https://alpha.example/not-returned' })
    const result = await fixture(envelope(value)).research(site)
    assert.equal(result.competitors.length, count)
    assert.equal(result.observations.length, 1)
    assert.equal(result.diagnostics?.status, 'partial')
    assert.equal(result.diagnostics?.rejectionCounts.observation_source, 1)
  }
})

test('a valid official citation survives an extra invented citation, using the actual retrieved spelling', async () => {
  const value = report()
  value.competitors[0].citations = [
    { url: 'https://www.alpha.example/product/', title: 'Model spelling' },
    { url: 'https://alpha.example/invented', title: 'Invented' },
  ]
  const result = await fixture(envelope(value)).research(site)
  assert.deepEqual(result.competitors[0].citations, [
    { url: 'https://alpha.example/product', title: 'alpha official product' },
  ])
  assert.equal(result.diagnostics?.rejectionCounts.citation_not_returned, 1)
})

test('complete structured output following a search preamble is parsed without repairing truncated JSON', async () => {
  const value = envelope()
  value.content[1].text = 'I checked public product sources.\n```json\n' + JSON.stringify(report()) + '\n```'
  assert.equal((await fixture(value).research(site)).competitors.length, 3)
  value.content[1].text = 'Search completed.\n' + JSON.stringify(report()).slice(0, -1)
  await assert.rejects(
    () => fixture(value).research(site),
    (error: unknown) =>
      error instanceof CompetitorResearchError && error.diagnostics?.reason === 'report_invalid_json',
  )
})

test('indexed fallback requires a returned official target citation and an independently supported product identity', async () => {
  const indexedSite = { ...site, title: 'target.example', description: '', text: '' }
  const value = report()
  const indexed = {
    ...value,
    profile: { ...value.profile, targetStatus: 'verified_product', citations: [{ url: site.url }] },
    competitors: value.competitors.map((competitor) => ({
      ...competitor,
      targetEvidence: value.profile.categoryEvidence,
    })),
  }
  const payload = envelope(indexed)
  payload.content[0].content!.push({
    type: 'web_search_result',
    url: site.url,
    title: 'Target Sensor Tools — hardware test data',
  })
  const result = await fixture(payload).research(indexedSite)
  assert.equal(result.diagnostics?.targetSource, 'indexed')
  assert.deepEqual(result.profile.citations, [
    { url: site.url, title: 'Target Sensor Tools — hardware test data' },
  ])
  assert.equal(result.competitors.length, 3)
  for (const bad of [
    envelope(indexed),
    envelope({
      ...indexed,
      profile: { ...indexed.profile, citations: [{ url: 'https://target.example/not-returned' }] },
    }),
    envelope({ ...indexed, profile: { ...indexed.profile, targetStatus: 'unverified' } }),
  ]) {
    await assert.rejects(
      () => fixture(bad).research(indexedSite),
      (error: unknown) => error instanceof CompetitorResearchError && error.code === 'target_unverified',
    )
  }
  payload.content[0].content!.at(-1)!.title = 'Buy this domain — target.example'
  await assert.rejects(
    () => fixture(payload).research(indexedSite),
    (error: unknown) => error instanceof CompetitorResearchError && error.code === 'target_unverified',
  )
})

test('safe stage diagnostics and trace metrics never contain prompts, credentials, product names, or provider errors', async () => {
  const diagnostics: ResearchDiagnostics[] = []
  const stages: string[] = []
  const metrics: Record<string, unknown>[] = []
  const trace: DiscoveryTrace = {
    traceId: 'fixture',
    stage: async (name, work) => {
      stages.push(name)
      return work({ metrics: (value) => metrics.push(value), failed: () => {} })
    },
    outcome: () => {},
  }
  const state = fixture()
  const result = await state.research(site, {
    trace,
    onDiagnostic: (diagnostic) => {
      diagnostics.push(diagnostic)
    },
  })
  assert.deepEqual(stages, ['provider_request', 'report_validation', 'domain_validation'])
  assert.equal(result.diagnostics?.candidatesAccepted, 3)
  assert.equal(diagnostics.at(-1)?.stage, 'complete')
  assert.doesNotMatch(
    JSON.stringify({ diagnostics, metrics }),
    /fixture-key|target\.example|Target Sensor|Vendor|hardware|private/,
  )
  const invalid = envelope()
  invalid.stop_reason = 'max_tokens'
  await assert.rejects(
    () => fixture(invalid).research(site),
    (error: unknown) =>
      error instanceof CompetitorResearchError &&
      error.diagnostics?.reason === 'provider_truncated' &&
      error.diagnostics.stage === 'provider',
  )
  const unauthenticated = fixture({ error: { message: 'private credential detail' } }, 401)
  await assert.rejects(
    () => unauthenticated.research(site),
    (error: unknown) =>
      error instanceof CompetitorResearchError &&
      error.diagnostics?.reason === 'provider_auth' &&
      !JSON.stringify(error.diagnostics).includes('credential'),
  )
  assert.equal(
    (
      await fixture().research(site, {
        onDiagnostic: async () => {
          throw new Error('Observer failure')
        },
      })
    ).competitors.length,
    3,
  )
})

test('a hung provider timeout closes the traced request stage before research returns its error', async () => {
  let providerStageEnded = false
  let providerCode = ''
  const trace: DiscoveryTrace = {
    traceId: 'timeout-fixture',
    stage: async (_name, task) => {
      try {
        return await task({ metrics: () => {}, failed: () => {} })
      } catch (error) {
        if (error instanceof CompetitorResearchError) providerCode = error.diagnostics?.reason || ''
        throw error
      } finally {
        providerStageEnded = true
      }
    },
    outcome: () => {},
  }
  const research = createCompetitorResearch({
    verifyDomains: unverifiedDomains,
    env: { ANTHROPIC_API_KEY: 'fixture' },
    timeoutMs: 5,
    fetch: async () => new Promise(() => {}),
  })
  await assert.rejects(
    () => research(site, { trace }),
    (error: unknown) => error instanceof CompetitorResearchError && error.code === 'timeout',
  )
  assert.equal(providerStageEnded, true)
  assert.equal(providerCode, 'provider_timeout')
})

test('directory mismatches remove only affected competitors and observations while unknown identities stay explicit', async () => {
  const state = fixture(envelope(), 200, undefined, async () => [
    { status: 'directory_mismatch', source: 'https://www.wikidata.org/wiki/Q1' },
    { status: 'directory_match', source: 'https://www.wikidata.org/wiki/Q2' },
    { status: 'unverified' },
  ])
  const result = await state.research(site)
  assert.deepEqual(
    result.competitors.map((item) => item.name),
    ['Beta', 'Gamma'],
  )
  assert.equal(result.observations.length, 0)
  assert.deepEqual(result.competitors[0].domainVerification, {
    status: 'directory_match',
    source: 'https://www.wikidata.org/wiki/Q2',
  })
  assert.deepEqual(result.competitors[1].domainVerification, { status: 'unverified' })
  assert.equal(result.diagnostics?.status, 'partial')
  assert.equal(result.diagnostics?.candidatesAccepted, 2)
  assert.equal(result.diagnostics?.rejectionCounts.candidate_domain_mismatch, 1)
  assert.equal(state.calls.length, 1)
  await assert.rejects(
    () =>
      fixture(envelope(), 200, undefined, async (candidates) =>
        candidates.map(() => ({ status: 'directory_mismatch' })),
      ).research(site),
    (error: unknown) =>
      error instanceof CompetitorResearchError &&
      error.diagnostics?.reason === 'no_grounded_competitors' &&
      error.diagnostics.stage === 'domains',
  )
})

test('directory unavailability stays unverified and the evaluation abort signal reaches the verifier', async () => {
  const controller = new AbortController()
  const state = fixture(envelope(), 200, undefined, async (_candidates, signal) => {
    assert.equal(signal, controller.signal)
    throw new Error('Private directory failure')
  })
  const result = await state.research(site, { signal: controller.signal })
  assert.equal(result.competitors.length, 3)
  assert.ok(result.competitors.every((item) => item.domainVerification?.status === 'unverified'))
  assert.doesNotMatch(JSON.stringify(result.diagnostics), /Private|directory failure/)
})

test('the default research factory uses the real directory module through bounded fixed-endpoint requests', async (t) => {
  let directoryCalls = 0
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    directoryCalls++
    const url = new URL(String(input))
    assert.equal(url.origin + url.pathname, 'https://www.wikidata.org/w/api.php')
    return Response.json(url.searchParams.get('action') === 'wbsearchentities' ? { search: [] } : {})
  })
  const research = createCompetitorResearch({
    env: { SIFTWAKE_ANTHROPIC_API_KEY: 'fixture' },
    fetch: async () => Response.json(envelope()),
  })
  const result = await research(site)
  assert.equal(directoryCalls, 3)
  assert.ok(result.competitors.every((item) => item.domainVerification?.status === 'unverified'))
})

test('tracking fields are removed only after matching raw returned sources and functional query fields survive', async () => {
  const payload = report()
  const raw =
    'https://alpha.example/product?utm_source=search&aid=1&label=campaign&sid=session&fbclid=click&gclid=google&msclkid=ms&plan=team&key=a%2Fb'
  const stored = 'https://alpha.example/product?plan=team&key=a%2Fb'
  payload.competitors[0].citations[0].url = raw
  payload.observations[0].url = raw
  const response = envelope(payload)
  response.content[0].content![0].url = raw
  const result = await fixture(response).research(site)
  assert.equal(result.competitors[0].citations[0].url, stored)
  assert.equal(result.observations[0].url, stored)
  payload.competitors[0].citations[0].url = stored
  payload.observations[0].url = stored
  const invented = envelope(payload)
  invented.content[0].content![0].url = raw
  const invalid = await fixture(invented).research(site)
  assert.deepEqual(
    invalid.competitors.map((item) => item.name),
    ['Beta', 'Gamma'],
  )
  assert.equal(invalid.observations.length, 0)
})

test('a sixth official citation survives the five-source cap', async () => {
  const payload = report()
  const others = Array.from({ length: 5 }, (_, i) => ({
    url: 'https://beta.example/page' + i,
    title: 'Other report',
  }))
  payload.competitors[0].citations.unshift(...others)
  const response = envelope(payload)
  response.content[0].content!.push(...others.map((source) => ({ ...source, type: 'web_search_result' })))
  const result = await fixture(response).research(site)
  const citations = result.competitors[0].citations
  assert.equal(citations.length, 5)
  assert.ok(citations.some((source) => source.url === 'https://alpha.example/product'))
  assert.equal(result.diagnostics?.status, 'complete')
})

test('repeated observations do not crowd out distinct claims, kinds or functional source URLs', async () => {
  const payload = report()
  const first = payload.observations[0]
  const tracked = first.url + '?utm_source=search'
  const other = first.url + '?plan=pro'
  payload.observations = [
    ...Array(10).fill(first),
    { ...first, url: tracked, title: 'Another heading' },
    { ...first, detail: 'The vendor also supports exporting hardware sensor data.' },
    { ...first, kind: 'release' },
    { ...first, url: other },
  ]
  const response = envelope(payload)
  response.content[0].content!.push(
    ...[tracked, other].map((url) => ({ url, type: 'web_search_result', title: 'Alpha' })),
  )
  const result = await fixture(response).research(site)
  assert.equal(result.observations.length, 4)
  assert.match(result.observations[1].detail, /exporting/)
  assert.equal(result.observations[2].kind, 'release')
  assert.equal(result.observations[3].url, other)
  assert.equal(result.diagnostics?.rejectionCounts.observation_limit, undefined)
})
