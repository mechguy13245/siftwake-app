import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { decodeJwt, decodeProtectedHeader, jwtVerify } from 'jose'
import { configured, normalize, parseCSV, scan } from '../lib/collect'
import { allowedAddress, allowedEndpoint, createTransport } from '../lib/connectors/http'
import type { Source } from '../lib/types'

const today = new Date().toISOString().slice(0, 10)
const now = new Date(Date.now() - 120000).toISOString()
const note = { kind: 'interview', product: 'VidLash', text: 'One tap to edit.', date: today }
function feed(provider: Source['provider'], env: Record<string, string>): Source {
  const configKey = 'FIXTURE_' + provider.toUpperCase()
  for (const [k, v] of Object.entries(env)) process.env[configKey + '_' + k] = v
  return {
    provider,
    configKey,
    name: 'Test',
    id: 'one',
    product: 'VidLash',
    policy: 'Fixture',
    expires: today,
    enabled: true,
    complete: false,
    exportAllowed: false,
    retentionDays: 30,
  }
}

test('normalization preserves price, dates and quoted experience while removing contact data', () => {
  const row = normalize({
    ...note,
    text: 'Mail jane+pilot@sample.test on 2026-02-07. “$99 for one edit?” Call +1 (555) 404-2255. @test /u/sample api_key=secret',
    country: 'us',
    language: 'en-us',
    url: 'https://example.org/review?token=secret&id=57#hash',
  })
  assert.equal(
    row.text,
    'Mail [email] on 2026-02-07. “$99 for one edit?” Call [number]. [handle] [handle] [credential]',
  )
  assert.equal(row.country, 'US')
  assert.equal(row.language, 'en-US')
  assert.equal(row.url, 'https://example.org/review?id=57')
  assert.equal(row.date, today + 'T00:00:00.000Z')
  assert.equal(normalize({ ...note, date: '2024-02-29T04:30:00+05:30' }).date, '2024-02-28T23:00:00.000Z')
  assert.equal(normalize({ ...note, kind: 'event', numerator: 0, denominator: 2 }).numerator, 0)
})

test('malformed records fail closed without echoing input', () => {
  for (const invalid of [
    { date: '2025-02-29' },
    { date: '2070-02-28' },
    { date: '06/07/2025' },
    { date: '2025-02-01T00:01:33' },
    { rating: 6 },
    { rating: '1.5' },
    { text: ' ' },
    { text: 'x'.repeat(4001) },
    { denominator: 0 },
    { numerator: 10 },
    { kind: 'event' },
    { kind: 'event', numerator: 2, denominator: 1 },
    { kind: 'event', numerator: 0, denominator: 0 },
    { url: 'javascript:alert()' },
    { url: 'https://user:pass@example.org' },
    { kind: 'analysis' },
    { secret: 'leak' },
    { externalId: 'jane@example.org' },
    { country: 'United States' },
  ])
    assert.throws(
      () => normalize({ ...note, ...invalid }),
      (e) => e instanceof Error && !e.message.includes('leak'),
    )
})

test('CSV supports quoted commas, newlines, BOM and safely quarantines bad rows', () => {
  const { rows, errors } = parseCSV(
    '\uFEFFProduct,kind,date,text,external_id,rating\r\nVidLash,review,2025-01-02,"Broken, too slow\nPlease fix",r1,2\r\nVidLash,review,2025-01-03,myemail@example.com,r2,9\r\nVidLash,review,2025-01-03,missing',
  )
  assert.deepEqual(rows, [
    {
      text: 'Broken, too slow\nPlease fix',
      product: 'VidLash',
      kind: 'review',
      date: '2025-01-02T00:00:00.000Z',
      externalId: 'r1',
      rating: 2,
    },
  ])
  assert.equal(errors.length, 2)
  assert.doesNotMatch(errors.join(' '), /@example/)
  for (const csv of [
    'product,text,kind,date,Date',
    'product,text,kind',
    'product,kind,date,text\na,review,2025-01-02,"unclosed',
    'product,kind,date,text\n' + 'a,review,2025-01-02,x\n'.repeat(501),
  ]) {
    const invalid = parseCSV(csv)
    assert.equal(invalid.rows.length, 0)
    assert.ok(invalid.errors.length)
  }
})

test('outbound HTTP pins public endpoints, retries only transient responses, never follows redirects', async () => {
  for (const ip of [
    '127.0.0.1',
    '192.168.0.5',
    '169.254.169.254',
    '172.23.0.9',
    '100.64.1.1',
    '10.0.0.1',
    '224.0.0.1',
    '::1',
  ])
    assert.equal(allowedAddress(ip), false)
  assert.equal(allowedAddress('8.8.4.4'), true)
  for (const uri of [
    'https://2130706433/path',
    'http://example.org',
    'https://staff.internal',
    'https://example.org:1234/',
    'https://[::1]/',
    'https://token@example.org/',
  ])
    assert.equal(allowedEndpoint(new URL(uri)), false)
  const url = new URL('https://example.org')
  let tries = 0
  const waits: number[] = []
  const send = createTransport(
    async () => ({ status: ++tries === 1 ? 429 : 200, retryAfter: '1', body: '{}' }),
    async (ms) => {
      waits.push(ms)
    },
  )
  assert.deepEqual(await send(url), {})
  assert.deepEqual(waits, [1000])
  tries = 0
  const reject = createTransport(async () => {
    tries++
    return { status: 302, body: 'secret location' }
  })
  await assert.rejects(() => reject(url), /302/)
  assert.equal(tries, 1)
})

test('licensed feed uses a two-day overlap, fixed host, same source, and deletion wins', async () => {
  const source = feed('licensed', { URL: 'https://licensed.example/feed', TOKEN: 'access' })
  const calls: URL[] = []
  const row = { ...note, externalId: 'r1' }
  const batch = await scan(source, now, [], async (url, options) => {
    calls.push(new URL(url))
    assert.equal(options?.headers?.Authorization, 'Bearer access')
    if (calls.length === 1) return { rows: [row], deletedIds: [], next: 'https://intruder.example/' }
    return { rows: [{ ...row, externalId: 'r2' }], deletedIds: ['r1'] }
  })
  assert.equal(calls.length, 2)
  assert.equal(calls[1].host, 'licensed.example')
  assert.equal(calls[1].searchParams.get('since'), new Date(Date.parse(now) - 172800000).toISOString())
  assert.equal(calls[1].searchParams.get('until'), batch.cursor)
  assert.equal(calls[1].searchParams.get('cursor'), 'https://intruder.example/')
  assert.equal(batch.rows.length, 1)
  assert.equal(batch.rows[0].externalId, 'r2')
  assert.deepEqual(batch.deletedIds, ['r1'])
  assert.deepEqual(batch.errors, [])
})

test('bad pages never move the cursor or leak provider payloads', async () => {
  const source = feed('licensed', { URL: 'https://licensed.example/feed', TOKEN: 'access' })
  const result = await scan(source, now, [], async () => ({
    rows: [{ ...note, externalId: 'z', product: 'Wrong' }],
    deletedIds: [],
  }))
  assert.equal(result.cursor, now)
  assert.equal(result.rows.length, 0)
  assert.ok(result.errors.length)
  await assert.rejects(
    () => scan(source, now, [], async () => ({ rows: [{ ...note, kind: 'event' }], deletedIds: [] })),
    /first-party/,
  )
  await assert.rejects(
    () =>
      scan(source, now, [], async () => {
        throw new Error('private detail')
      }),
    (e) => e instanceof Error && !e.message.includes('private'),
  )
  await assert.rejects(
    () => scan(source, now, [], async () => ({ rows: [], deletedIds: [], next: 'loop' })),
    /10 pages/,
  )
  for (const disabled of [{ enabled: false }, { expires: '2000-01-01' }, { policy: '' }])
    await assert.rejects(
      () => scan({ ...source, ...disabled }, undefined, [], async () => assert.fail('network reached')),
      /agreement/,
    )
})

test('Apple signs a team JWT, follows same-app links and detects removed reviews', async () => {
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const source = feed('apple', {
    KEY_ID: 'ABC',
    ISSUER_ID: 'team',
    PRIVATE_KEY: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    APP_ID: '123',
  })
  const result = await scan(source, now, ['r1', 'gone'], async (url, opts) => {
    const token = opts!.headers!.Authorization.slice(7)
    assert.equal(decodeProtectedHeader(token).kid, 'ABC')
    await jwtVerify(token, pair.publicKey, { issuer: 'team', audience: 'appstoreconnect-v1' })
    if (url.searchParams.has('next')) return { data: [] }
    return {
      data: [
        {
          id: 'r1',
          attributes: {
            rating: 3,
            title: 'Quick',
            body: 'But expensive',
            createdDate: now,
            territory: 'USA',
          },
        },
      ],
      links: { next: '?next=true' },
    }
  })
  assert.deepEqual(result.deletedIds, ['gone'])
  assert.equal(result.rows[0].country, 'US')
  assert.equal(result.rows[0].text, 'Quick\nBut expensive')
  await assert.rejects(
    () => scan(source, now, [], async () => ({ data: [], links: { next: 'https://bad.example/' } })),
    /pagination/,
  )
})

test('Google signs a service account assertion, follows tokens and excludes developer comments', async () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const source = feed('play', {
    PACKAGE: 'com.example.test',
    CLIENT_EMAIL: 'account@example.org',
    PRIVATE_KEY: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString().replaceAll('\n', '\\n'),
  })
  const result = await scan(source, now, [], async (url, opts) => {
    if (url.host === 'oauth2.googleapis.com') {
      const assertion = opts!.form!.get('assertion')!
      await jwtVerify(assertion, pair.publicKey, { issuer: 'account@example.org', audience: url.href })
      assert.equal(decodeJwt(assertion).scope, 'https://www.googleapis.com/auth/androidpublisher')
      return { access_token: 'provider' }
    }
    assert.equal(opts!.headers!.Authorization, 'Bearer provider')
    if (url.searchParams.get('token') === 'second') return { reviews: [] }
    return {
      tokenPagination: { nextPageToken: 'second' },
      reviews: [
        {
          reviewId: 'r1',
          comments: [
            { developerComment: { text: 'developer reply' } },
            {
              userComment: {
                text: 'User comment',
                reviewerLanguage: 'en_US',
                starRating: 4,
                lastModified: { seconds: Math.floor(Date.parse(now) / 1000) },
              },
            },
          ],
        },
      ],
    }
  })
  assert.equal(result.rows[0].text, 'User comment')
  assert.equal(result.rows[0].language, 'en-US')
  assert.equal(result.rows[0].country, undefined)
})

test('Reddit requires approval and reconciles posts before search without retaining authors', async () => {
  const source = feed('reddit', {
    APPROVED: 'no',
    USER_AGENT: 'web:tests:1.0 (by /u/test)',
    CLIENT_ID: 'a',
    CLIENT_SECRET: 'b',
    QUERY: 'studio',
  })
  assert.equal(configured(source), false)
  await assert.rejects(() => scan(source, now, [], async () => assert.fail('network reached')), /approvals/)
  process.env.FIXTURE_REDDIT_APPROVED = 'yes'
  const post = {
    kind: 't3',
    data: {
      author: 'private',
      name: 't3_abc',
      title: 'Edit',
      selftext: 'Fixed my clip',
      created_utc: Date.parse(now) / 1000,
    },
  }
  const result = await scan(source, now, ['t3_old', 't3_abc'], async (url, opts) => {
    if (url.pathname === '/api/v1/access_token') return { access_token: 'ok' }
    assert.equal(opts!.headers!['User-Agent'], process.env.FIXTURE_REDDIT_USER_AGENT)
    if (url.pathname === '/api/info') return { data: { children: [post] } }
    assert.equal(url.searchParams.get('q'), 'studio')
    return {
      data: {
        children: [
          { ...post, data: { ...post.data, name: 't3_zzz', selftext: '[deleted]' } },
          { ...post, data: { ...post.data, selftext: 'Old text still indexed' } },
          { ...post, data: { ...post.data, name: 't3_old', selftext: 'Withdrawn text still indexed' } },
        ],
      },
    }
  })
  assert.deepEqual(result.deletedIds, ['t3_old', 't3_zzz'])
  assert.equal(result.rows.length, 1)
  assert.equal(result.rows[0].text, 'Edit\nFixed my clip')
  assert.doesNotMatch(JSON.stringify(result), /private|still indexed/)
})

test('later page failure preserves confirmed withdrawals without importing partial data or moving the cursor', async () => {
  const source = feed('licensed', { URL: 'https://licensed.example/feed', TOKEN: 'access' })
  const batch = await scan(source, now, ['old'], async (url) => {
    if (url.searchParams.has('cursor')) throw new Error('proprietary details')
    return { rows: [{ ...note, externalId: 'r1' }], deletedIds: ['old'], next: 'second' }
  })
  assert.equal(batch.cursor, now)
  assert.deepEqual(batch.rows, [])
  assert.deepEqual(batch.deletedIds, ['old'])
  assert.equal(batch.errors.length, 1)
  assert.doesNotMatch(batch.errors[0], /proprietary/)
})

test('invalid Apple records or a truncated listing do not imply deletion', async () => {
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const source = feed('apple', {
    KEY_ID: 'ABC',
    ISSUER_ID: 'team',
    PRIVATE_KEY: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    APP_ID: '123',
  })
  const batch = await scan(source, now, ['retained'], async () => ({
    data: [{ id: 'bad', attributes: { createdDate: now, rating: 7, body: 'invalid rating' } }],
  }))
  assert.equal(batch.cursor, now)
  assert.deepEqual(batch.deletedIds, [])
  assert.equal(batch.errors.length, 1)
  await assert.rejects(
    () => scan(source, now, ['retained'], async () => ({ data: [], meta: { paging: { total: 2 } } })),
    /incomplete/,
  )
})

test('sample CSV in setup instructions can be imported', async () => {
  const { readFileSync } = await import('node:fs')
  const doc = readFileSync('docs/sources.md', 'utf8')
  const csv = doc.split('```csv\n')[1].split('```')[0]
  const batch = parseCSV(csv)
  assert.deepEqual(batch.errors, [])
  assert.equal(batch.rows.length, 2)
  assert.equal(batch.rows[1].denominator, 7)
})

test('licensed records cannot supply observed events with padded type fields', async () => {
  const source = feed('licensed', { URL: 'https://licensed.example/feed', TOKEN: 'access' })
  const row = { ...note, externalId: 'event-1', kind: ' event\t', numerator: 3, denominator: 5 }
  await assert.rejects(
    () => scan(source, now, [], async () => ({ rows: [row], deletedIds: [] })),
    /first-party/,
  )
})

test('licensed retention follows the last correction across pages while withdrawals always win', async () => {
  const source = feed('licensed', { URL: 'https://licensed.example/feed', TOKEN: 'access' })
  const old = new Date(Date.now() - 45 * 86_400_000).toISOString()
  const row = (externalId: string, date: string) => ({ ...note, externalId, date })
  const batch = await scan(source, now, [], async (url) =>
    url.searchParams.has('cursor')
      ? { rows: [row('restored', now), row('expired', old), row('withdrawn', now)], deletedIds: [] }
      : { rows: [row('restored', old), row('expired', now)], deletedIds: ['withdrawn'], next: '2' },
  )
  assert.deepEqual(batch.errors, [])
  assert.deepEqual(batch.rows, [row('restored', now)])
  assert.deepEqual(batch.deletedIds.sort(), ['expired', 'withdrawn'])
})
