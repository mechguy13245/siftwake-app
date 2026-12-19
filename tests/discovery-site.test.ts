import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createSiteReader,
  normalizeSiteUrl,
  parseSite,
  robotsAllow,
  SiteReadError,
  type SiteResponse,
} from '../lib/discovery/site'

const html =
  '<html><head><title>Example product</title><meta name="description" content="Hardware data infrastructure for engineering teams."></head><body><main><h1>Analyze your hardware data</h1><p>Find test results and compare sensor data in one workspace.</p></main></body></html>'
const response = (body = html, status = 200, headers: Record<string, string> = {}): SiteResponse => ({
  status,
  body,
  headers: { 'content-type': 'text/html', ...headers },
})
function fixture(pages: Record<string, SiteResponse>, addresses: Record<string, string[]> = {}) {
  const calls: string[] = []
  const resolved: string[] = []
  const reader = createSiteReader({
    resolve: async (hostname) => {
      resolved.push(hostname)
      return (addresses[hostname] || ['93.184.215.14']).map((address) => ({ address }))
    },
    request: async (url, address, _signal, limit) => {
      calls.push(url.href)
      assert.equal(address, (addresses[url.hostname] || ['93.184.215.14'])[0])
      assert.ok(limit <= 1_500_000)
      const entry = pages[url.href]
      assert.ok(entry, 'Unexpected fixture request ' + url.href)
      return entry
    },
    now: () => Date.parse('2026-12-19T12:00:00Z'),
  })
  return { reader, calls, resolved }
}

test('website addresses normalize to public HTTPS without credentials, tracking queries or fragments', () => {
  assert.equal(normalizeSiteUrl(' example.com/pricing?campaign=secret#plans '), 'https://example.com/pricing')
  assert.equal(normalizeSiteUrl('https://EXAMPLE.com:443/a/../features'), 'https://example.com/features')
  for (const value of [
    '',
    'http://example.com',
    'https://user:pass@example.com',
    'file:///private/data',
    'https://127.0.0.1',
    'https://2130706433',
    'https://[::1]',
    'https://app.local',
    'https://localhost',
    'https://example.com:8443',
    'https://example.com\\@localhost',
    'https://example.com/\nsecret',
    'x'.repeat(2049),
  ])
    assert.throws(() => normalizeSiteUrl(value), SiteReadError, value)
})

test('HTML extraction keeps product facts and useful same-site links while removing hidden, navigation and form text', () => {
  const page = parseSite(
    `<!doctype html><html><head>
    <title>Example &amp; Sensors</title><meta name="description" content="Understand &amp; explore data.">
    <meta property="og:title" content="Ignored fallback"><script>secret = 'hidden script';</script>
    </head><body>
    <nav>Ignore navigation text <a href="/pricing?utm_source=test#plans">Pricing</a></nav>
    <main><h1>See your sensor data</h1><p>Understand hardware test runs.</p>
    <div hidden>Hidden attribute</div><div style="display: none">Hidden style</div><div aria-hidden="true">Hidden aria</div>
    <form><label>Private account</label><input value="private-input"><a href="/account">Account</a></form>
    <a href="/features">Explore <strong>features</strong></a><a href="/features?campaign=two">Duplicate</a>
    <a href="https://external.example/pricing">External</a><a href="javascript:alert(1)">Script</a>
    <a href="/download.pdf">PDF</a><a href="/private" rel="nofollow">Private</a>
    <p>Reach demo@example.com for more information.</p></main>
    <footer>Ignore footer text</footer></body></html>`,
    'https://example.com/',
    '2026-12-19T12:00:00Z',
  )
  assert.equal(page.title, 'Example & Sensors')
  assert.equal(page.description, 'Understand & explore data.')
  assert.match(page.text, /See your sensor data\nUnderstand hardware test runs/)
  assert.doesNotMatch(
    page.text,
    /hidden script|Ignore navigation|Ignore footer|Hidden attribute|Hidden style|Hidden aria|Private account|private-input|demo@example.com/,
  )
  assert.deepEqual(page.links, [
    { url: 'https://example.com/pricing', label: 'Pricing' },
    { url: 'https://example.com/features', label: 'Explore features' },
  ])
  assert.equal(page.fetchedAt, '2026-12-19T12:00:00Z')
})

test('page content is bounded and pricing links are retained ahead of ordinary navigation', () => {
  const links = Array.from({ length: 70 }, (_, i) => `<a href="/page-${i}">Page ${i}</a>`).join('')
  const page = parseSite(
    `<html><head><title>${'Title '.repeat(100)}</title></head><body><main>${'Long content '.repeat(3000)}${links}<a href="/pricing">Pricing</a><a href="/changelog">Updates</a></main></body></html>`,
    'https://example.com',
  )
  assert.equal(page.title.length, 240)
  assert.ok(page.text.length <= 12000)
  assert.equal(page.links.length, 40)
  assert.equal(page.links[0].url, 'https://example.com/pricing')
  assert.equal(page.links[1].url, 'https://example.com/changelog')
  const nofollow = parseSite(
    '<html><head><meta name="robots" content="noindex, nofollow"></head><body><a href="/pricing">Pricing</a></body></html>',
    'https://example.com',
  )
  assert.deepEqual(nofollow.links, [])
})

test('robots rules select Siftwake groups, combine matching groups and use longest allow/disallow matches', () => {
  const policy = `User-agent: *
Disallow: /
User-agent: Siftwake
Disallow: /private
Allow: /private/public
Disallow: /*.pdf$
User-agent: Siftwake
Disallow: /blocked
Allow: /same
Disallow: /same`
  assert.equal(robotsAllow(policy, 'https://example.com/'), true)
  assert.equal(robotsAllow(policy, 'https://example.com/private/report'), false)
  assert.equal(robotsAllow(policy, 'https://example.com/private/public/example'), true)
  assert.equal(robotsAllow(policy, 'https://example.com/blocked'), false)
  assert.equal(robotsAllow(policy, 'https://example.com/same'), true)
  assert.equal(robotsAllow(policy, 'https://example.com/manual.pdf'), false)
  assert.equal(robotsAllow(policy, 'https://example.com/manual.pdf/overview'), true)
  assert.equal(robotsAllow('User-agent: *\nDisallow: /secret', 'https://example.com/secret'), false)
  assert.equal(robotsAllow('User-agent: *\nDisallow:', 'https://example.com/anything'), true)
  assert.equal(
    robotsAllow('User-agent: *\nDisallow: /caf%C3%A9', 'https://example.com/caf%C3%A9/menu'),
    false,
  )
  assert.equal(robotsAllow('User-agent: *\nDisallow: /p%61th', 'https://example.com/path'), false)
  assert.equal(
    robotsAllow('User-agent: *\nDisallow: /private%2Fitem', 'https://example.com/private/item'),
    true,
  )
})

test('reader checks robots first, pins a resolved public address and returns the final page timestamp', async () => {
  const { reader, calls, resolved } = fixture({
    'https://example.com/robots.txt': response('User-agent: *\nAllow: /', 200, {
      'content-type': 'text/plain',
    }),
    'https://example.com/': response(),
  })
  const page = await reader('example.com?utm_source=ignored')
  assert.equal(page.title, 'Example product')
  assert.equal(page.fetchedAt, '2026-12-19T12:00:00.000Z')
  assert.deepEqual(calls, ['https://example.com/robots.txt', 'https://example.com/'])
  assert.deepEqual(resolved, ['example.com', 'example.com'])
})

test('private, mixed, empty and rebound DNS results stop before any unsafe connection', async () => {
  for (const addresses of [['127.0.0.1'], ['93.184.215.14', '10.0.0.2'], [], ['169.254.169.254'], ['::1']]) {
    const { reader, calls } = fixture({}, { 'example.com': addresses })
    await assert.rejects(() => reader('example.com'), /public internet addresses/)
    assert.equal(calls.length, 0)
  }
  let resolveCount = 0
  const calls: string[] = []
  const reader = createSiteReader({
    resolve: async () => [{ address: ++resolveCount === 1 ? '93.184.215.14' : '127.0.0.1' }],
    request: async (url) => {
      calls.push(url.href)
      return response('', 404)
    },
  })
  await assert.rejects(() => reader('example.com'), /public internet addresses/)
  assert.deepEqual(calls, ['https://example.com/robots.txt'])
})

test('each redirect rechecks the destination and its crawl rules before collecting HTML', async () => {
  const { reader, calls } = fixture({
    'https://example.com/robots.txt': response('', 404),
    'https://example.com/': response('', 302, { location: 'https://www.example.com/product' }),
    'https://www.example.com/robots.txt': response('User-agent: *\nAllow: /', 200, {
      'content-type': 'text/plain',
    }),
    'https://www.example.com/product': response(),
  })
  assert.equal((await reader('example.com')).url, 'https://www.example.com/product')
  assert.deepEqual(calls, [
    'https://example.com/robots.txt',
    'https://example.com/',
    'https://www.example.com/robots.txt',
    'https://www.example.com/product',
  ])
  for (const destination of [
    'https://127.0.0.1/secret',
    'http://example.com',
    'https://user:secret@example.com',
    'https://example.com:8443/',
  ]) {
    const state = fixture({
      'https://example.com/robots.txt': response('', 404),
      'https://example.com/': response('', 302, { location: destination }),
    })
    await assert.rejects(() => state.reader('example.com'), SiteReadError)
    assert.equal(state.calls.length, 2)
  }
})

test('a disallowed redirect target or failed robots response cannot be bypassed', async () => {
  const blocked = fixture({
    'https://example.com/robots.txt': response('User-agent: *\nDisallow: /private', 200, {
      'content-type': 'text/plain',
    }),
    'https://example.com/': response('', 302, { location: '/private' }),
  })
  await assert.rejects(() => blocked.reader('example.com'), /crawl rules do not allow/)
  assert.deepEqual(blocked.calls, ['https://example.com/robots.txt', 'https://example.com/'])
  for (const status of [401, 403, 429, 500, 503]) {
    const state = fixture({ 'https://example.com/robots.txt': response('private diagnostic', status) })
    await assert.rejects(
      () => state.reader('example.com'),
      (error: unknown) => error instanceof SiteReadError && !error.message.includes('private diagnostic'),
    )
    assert.equal(state.calls.length, 1)
  }
  const brokenPolicy = fixture({
    'https://example.com/robots.txt': response('<!doctype html><html>Robot check</html>'),
  })
  await assert.rejects(() => brokenPolicy.reader('example.com'), /unreadable crawl policy/)
})

test('robots redirects are public, bounded and not treated as permission to read a disallowed page', async () => {
  const { reader, calls } = fixture({
    'https://example.com/robots.txt': response('', 301, { location: '/crawl-policy.txt' }),
    'https://example.com/crawl-policy.txt': response('User-agent: *\nDisallow: /', 200, {
      'content-type': 'text/plain',
    }),
  })
  await assert.rejects(() => reader('example.com'), /crawl rules do not allow/)
  assert.equal(calls.length, 2)
  const loop = fixture({ 'https://example.com/robots.txt': response('', 302, { location: '/robots.txt' }) })
  await assert.rejects(() => loop.reader('example.com'), /redirects too many times/)
  assert.equal(loop.calls.length, 4)
  const unsafe = fixture({
    'https://example.com/robots.txt': response('', 302, { location: 'https://127.0.0.1/policy' }),
  })
  await assert.rejects(() => unsafe.reader('example.com'), SiteReadError)
  assert.equal(unsafe.calls.length, 1)
})

test('page redirects are bounded, and inaccessible, binary, oversized or challenge pages do not become evidence', async () => {
  const loop = fixture({
    'https://example.com/robots.txt': response('', 404),
    'https://example.com/': response('', 302, { location: '/' }),
  })
  await assert.rejects(() => loop.reader('example.com'), /redirects too many times/)
  assert.equal(loop.calls.length, 5)
  for (const page of [
    response('denied', 403),
    response('rate limit', 429),
    response('no content', 404),
    response('binary', 200, { 'content-type': 'application/pdf' }),
    response('x'.repeat(1_500_001)),
    response('<title>Just a moment...</title><p>Enable cookies and JavaScript to verify you are human.</p>'),
    response('<title>A</title>'),
    response(html, 200, { 'content-encoding': 'gzip' }),
  ]) {
    const state = fixture({
      'https://example.com/robots.txt': response('', 404),
      'https://example.com/': page,
    })
    await assert.rejects(() => state.reader('example.com'), SiteReadError)
    assert.equal(state.calls.length, 2)
  }
})

test('timeouts and transport errors return a bounded public message without raw network diagnostics', async () => {
  const reader = createSiteReader({
    resolve: async () => {
      throw new Error('private resolver detail 10.0.0.5')
    },
  })
  await assert.rejects(
    () => reader('example.com'),
    (error: unknown) => error instanceof SiteReadError && !error.message.includes('10.0.0.5'),
  )
  const timeout = createSiteReader({ timeoutMs: 10, resolve: async () => new Promise(() => {}) })
  const keepAlive = setTimeout(() => {}, 100)
  try {
    await assert.rejects(() => timeout('example.com'), /too long to respond/)
  } finally {
    clearTimeout(keepAlive)
  }
})

test('caller cancellation reaches the active request and prevents later page requests', async () => {
  const controller = new AbortController()
  let requests = 0
  let cancelled = false
  const reader = createSiteReader({
    resolve: async () => [{ address: '93.184.216.34' }],
    request: async (_url, _address, signal) => {
      requests++
      signal.addEventListener(
        'abort',
        () => {
          cancelled = true
        },
        { once: true },
      )
      controller.abort(new Error('Private cancellation reason'))
      return new Promise(() => {})
    },
  })
  await assert.rejects(
    () => reader('example.com', controller.signal),
    (error: unknown) => error instanceof SiteReadError && !error.message.includes('Private cancellation'),
  )
  assert.equal(cancelled, true)
  assert.equal(requests, 1)
  let resolved = false
  const stopped = createSiteReader({
    resolve: async () => {
      resolved = true
      return []
    },
  })
  await assert.rejects(() => stopped('example.com', controller.signal))
  assert.equal(resolved, false)
})
