import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CompetitorResearchError,
  createCompetitorResearch,
  researchConfigured,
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

function fixture(value: unknown = envelope(), status = 200, body?: string) {
  const calls: { url: string; init: RequestInit }[] = []
  const research = createCompetitorResearch({
    env: { SIFTWAKE_ANTHROPIC_API_KEY: 'fixture-key' },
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
    { type: 'web_search_20260318', name: 'web_search', max_uses: 3, allowed_callers: ['direct'] },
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

test('missing credentials stop before network access and configuration prefers the app-specific key', async () => {
  const research = createCompetitorResearch({
    env: {},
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
    envelope({ ...report(), competitors: report().competitors.slice(0, 2) }),
    envelope({ ...report(), competitors: [...report().competitors, ...report().competitors] }),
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

test('invented, missing, private and unrelated citations are rejected', async () => {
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
    await assert.rejects(() => fixture(envelope(value)).research(site), CompetitorResearchError, citedUrl)
  }
  const noCitations = report()
  noCitations.competitors[0].citations = []
  await assert.rejects(() => fixture(envelope(noCitations)).research(site), CompetitorResearchError)
  const noSearch = envelope()
  noSearch.content = noSearch.content.filter((block) => block.type === 'text')
  await assert.rejects(() => fixture(noSearch).research(site), CompetitorResearchError)
  const differentQuery = envelope()
  differentQuery.content[0].content![0].url += '?version=actual'
  await assert.rejects(() => fixture(differentQuery).research(site), CompetitorResearchError)
})

test('target identity, relevance evidence, duplicate competitors and unrelated observations must match the supplied site', async () => {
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
    await assert.rejects(() => fixture(envelope(value)).research(site), CompetitorResearchError)
  }
})

test('provider rate limits, oversized responses, transport failures and timeouts stay safe and do not retry', async () => {
  const overBudget = envelope()
  overBudget.usage.server_tool_use.web_search_requests = 4
  await assert.rejects(() => fixture(overBudget).research(site), CompetitorResearchError)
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
