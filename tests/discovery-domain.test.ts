import test from 'node:test'
import assert from 'node:assert/strict'
import { createDomainVerifier } from '../lib/discovery/domain'

const website = (value: string, rank = 'normal') => ({
  rank,
  mainsnak: { datavalue: { value } },
})
const entity = (id: string, label: string, urls: string[], aliases: string[] = []) => ({
  id,
  labels: { en: { value: label } },
  aliases: { en: aliases.map((value) => ({ value })) },
  claims: {
    P31: [{ mainsnak: { datavalue: { value: { id: 'Q4830453' } } } }],
    P856: urls.map((url) => website(url)),
  },
})

function fixture(entities: Record<string, unknown>, searchIds = Object.keys(entities)) {
  const calls: URL[] = []
  const verify = createDomainVerifier({
    fetch: async (input, init) => {
      const url = new URL(String(input))
      calls.push(url)
      assert.equal(url.origin + url.pathname, 'https://www.wikidata.org/w/api.php')
      assert.equal(init?.redirect, 'error')
      assert.equal(init?.method, 'GET')
      assert.equal(new Headers(init?.headers).get('authorization'), null)
      assert.equal(new Headers(init?.headers).get('x-api-key'), null)
      return Response.json(
        url.searchParams.get('action') === 'wbsearchentities'
          ? { search: searchIds.map((id) => ({ id })) }
          : { entities },
      )
    },
  })
  return { verify, calls }
}

test('canonical domain matches corroborate an exact name or alias without fetching company URLs', async () => {
  const state = fixture({ Q1: entity('Q1', 'Alpha Incorporated', ['http://www.alpha.example/'], ['Alpha']) })
  assert.deepEqual(await state.verify([{ name: 'ALPHA', url: 'https://alpha.example/product' }]), [
    { status: 'directory_match', source: 'https://www.wikidata.org/wiki/Q1' },
  ])
  assert.equal(state.calls.length, 2)
  assert.equal(state.calls[0].searchParams.get('search'), 'ALPHA')
  assert.equal(state.calls[1].searchParams.get('ids'), 'Q1')
})

test('exact Kuehne+Nagel conflicts with the canonical record while the unsupported Inc. name stays unresolved', async () => {
  const state = fixture({
    Q671267: entity('Q671267', 'Kuehne + Nagel', [
      'https://home.kuehne-nagel.com/',
      'https://us.kuehne-nagel.com/',
    ]),
  })
  assert.deepEqual(await state.verify([{ name: 'Kuehne+Nagel', url: 'https://kuehne-nagelinc.com/' }]), [
    { status: 'directory_mismatch', source: 'https://www.wikidata.org/wiki/Q671267' },
  ])
  assert.deepEqual(await state.verify([{ name: 'Kuehne+Nagel Inc.', url: 'https://kuehne-nagelinc.com/' }]), [
    { status: 'unverified' },
  ])
})

test('same-name entities and homonyms stay unverified even when one website matches', async () => {
  for (const secondUrls of [['https://other.example/'], ['https://alpha.example/'], []]) {
    const state = fixture({
      Q1: entity('Q1', 'Alpha', ['https://alpha.example/']),
      Q2: entity('Q2', 'Alpha', secondUrls),
    })
    assert.deepEqual(await state.verify([{ name: 'Alpha', url: 'https://alpha.example/' }]), [
      { status: 'unverified' },
    ])
  }
})

test('multiple current official domains are accepted without guessing ownership of sibling or parent hosts', async () => {
  const multi = fixture({
    Q1: entity('Q1', 'Alpha', ['https://alpha.example/', 'https://alpha-company.example/']),
  })
  assert.equal(
    (await multi.verify([{ name: 'Alpha', url: 'https://alpha-company.example/' }]))[0].status,
    'directory_match',
  )
  const regional = fixture({ Q1: entity('Q1', 'Alpha', ['https://home.alpha.example/']) })
  for (const url of ['https://alpha.example/', 'https://new.alpha.example/'])
    assert.deepEqual(await regional.verify([{ name: 'Alpha', url }]), [{ status: 'unverified' }])
  const suffix = fixture({ Q1: entity('Q1', 'Alpha', ['https://alpha.co.uk/']) })
  assert.deepEqual(await suffix.verify([{ name: 'Alpha', url: 'https://other.co.uk/' }]), [
    { status: 'unverified' },
  ])
  const shared = fixture({ Q1: entity('Q1', 'Alpha', ['https://hosting.example/alpha']) })
  assert.deepEqual(await shared.verify([{ name: 'Alpha', url: 'https://hosting.example/other' }]), [
    { status: 'unverified' },
  ])
})

test('fuzzy labels, unsupported entities, absent websites and unsafe canonical URLs never cause exclusion', async () => {
  const values = [
    entity('Q1', 'Alpha Pro', ['https://alpha.example/']),
    entity('Q1', 'Alpha', []),
    entity('Q1', 'Alpha', ['https://127.0.0.1/']),
    entity('Q1', 'Alpha', ['https://user:password@alpha.example/']),
    { ...entity('Q1', 'Alpha', ['https://alpha.example/']), claims: { P31: [], P856: [] } },
  ]
  for (const value of values)
    assert.deepEqual(
      await fixture({ Q1: value }).verify([{ name: 'Alpha', url: 'https://other.example/' }]),
      [{ status: 'unverified' }],
    )
  const noMatch = fixture({}, [])
  assert.deepEqual(await noMatch.verify([{ name: 'New brand', url: 'https://new.example/' }]), [
    { status: 'unverified' },
  ])
  assert.equal(noMatch.calls.length, 1)
})

test('deprecated and ended website statements do not supply current canonical evidence', async () => {
  const value = entity('Q1', 'Alpha', [])
  value.claims.P856.push(website('https://former.example/', 'deprecated'))
  assert.deepEqual(
    await fixture({ Q1: value }).verify([{ name: 'Alpha', url: 'https://current.example/' }]),
    [{ status: 'unverified' }],
  )
  const ended = {
    ...value,
    claims: {
      ...value.claims,
      P856: [
        {
          ...website('https://former.example/'),
          qualifiers: { P582: [{ datavalue: { value: { time: '+2020-01-01T00:00:00Z' } } }] },
        },
      ],
    },
  }
  assert.deepEqual(
    await fixture({ Q1: ended }).verify([{ name: 'Alpha', url: 'https://current.example/' }]),
    [{ status: 'unverified' }],
  )
})

test('the verifier caps searches at five, batches entities once and never exceeds two concurrent requests', async () => {
  let active = 0,
    maximum = 0,
    searches = 0,
    entityReads = 0
  const values = Array.from({ length: 7 }, (_, i) => ({
    name: 'Brand' + i,
    url: 'https://brand' + i + '.example/',
  }))
  const verify = createDomainVerifier({
    fetch: async (input) => {
      active++
      maximum = Math.max(maximum, active)
      await new Promise((resolve) => setTimeout(resolve, 2))
      active--
      const url = new URL(String(input))
      if (url.searchParams.get('action') === 'wbsearchentities') {
        searches++
        return Response.json({
          search: [{ id: 'Q' + (Number(url.searchParams.get('search')!.slice(5)) + 1) }],
        })
      }
      entityReads++
      const ids = url.searchParams.get('ids')!.split('|')
      return Response.json({
        entities: Object.fromEntries(
          ids.map((id) => {
            const index = Number(id.slice(1)) - 1
            return [id, entity(id, values[index].name, [values[index].url])]
          }),
        ),
      })
    },
  })
  const results = await verify(values)
  assert.equal(searches, 5)
  assert.equal(entityReads, 1)
  assert.equal(maximum, 2)
  assert.equal(results.filter((result) => result.status === 'directory_match').length, 5)
  assert.deepEqual(results.slice(5), [{ status: 'unverified' }, { status: 'unverified' }])
})

test('truncated, malformed, rate-limited and oversized responses remain unverified without retries', async () => {
  for (const response of [
    () => Response.json({ search: [{ id: 'Q1' }], 'search-continue': 5 }),
    () => Response.json({ error: { code: 'maxlag' } }),
    () => new Response('private remote error', { status: 429 }),
    () => new Response('{invalid'),
    () => new Response('x'.repeat(100_001)),
    () => Response.json({ search: [{ id: 'https://private.example/' }] }),
  ]) {
    let calls = 0
    const verify = createDomainVerifier({ fetch: async () => (calls++, response()) })
    const result = await verify([{ name: 'Alpha', url: 'https://alpha.example/' }])
    assert.deepEqual(result, [{ status: 'unverified' }])
    assert.equal(calls, 1)
    assert.doesNotMatch(JSON.stringify(result), /private|remote|error/)
  }
})

test('the total directory deadline aborts hung requests and unsafe inputs never reach the endpoint', async () => {
  let signal: AbortSignal | null | undefined
  let calls = 0
  const verify = createDomainVerifier({
    timeoutMs: 5,
    fetch: async (_input, init) => {
      calls++
      signal = init?.signal
      return new Promise(() => {})
    },
  })
  assert.deepEqual(await verify([{ name: 'Alpha', url: 'https://alpha.example/' }]), [
    { status: 'unverified' },
  ])
  assert.equal(signal?.aborted, true)
  assert.equal(calls, 1)
  assert.deepEqual(await verify([{ name: 'Alpha', url: 'https://127.0.0.1/' }]), [{ status: 'unverified' }])
  assert.equal(calls, 1)
})

test('external cancellation stops directory workers before additional lookups or the entity batch', async () => {
  const controller = new AbortController()
  let calls = 0
  const verify = createDomainVerifier({
    fetch: async (_input, init) => {
      calls++
      controller.abort()
      assert.equal(init?.signal?.aborted, true)
      return Response.json({ search: [{ id: 'Q1' }] })
    },
  })
  const candidates = Array.from({ length: 5 }, (_, i) => ({
    name: 'Brand' + i,
    url: 'https://brand' + i + '.example/',
  }))
  assert.deepEqual(
    await verify(candidates, controller.signal),
    candidates.map(() => ({ status: 'unverified' })),
  )
  await new Promise<void>((resolve) => setImmediate(resolve))
  assert.equal(calls, 1)
  assert.deepEqual(
    await verify(candidates, controller.signal),
    candidates.map(() => ({ status: 'unverified' })),
  )
  assert.equal(calls, 1)
})
