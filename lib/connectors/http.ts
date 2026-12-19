import { lookup } from 'node:dns/promises'
import { request } from 'node:https'
import { isIPv4 } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { SourceError } from './records'

type Options = { headers?: Record<string, string>; form?: URLSearchParams; format?: 'rss' }
export type Send = (url: URL, options?: Options) => Promise<unknown>
type Reply = { status: number; body: string; retryAfter?: string }

export function allowedAddress(ip: string) {
  if (!isIPv4(ip)) return false
  const [a, b, c] = ip.split('.').map(Number)
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  )
}

export function allowedEndpoint(url: URL) {
  const host = url.hostname.toLowerCase()
  return (
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    !url.port &&
    !url.hash &&
    host.includes('.') &&
    !isIPv4(host) &&
    !host.startsWith('[') &&
    !host.endsWith('.') &&
    !/(?:^|\.)(?:local|localhost|internal|home|lan|onion|arpa)$/i.test(host)
  )
}

// Resolve once, reject special-use addresses, then connect to that same address.
// TLS certificate verification and SNI both use the original hostname. No redirects.
async function download(url: URL, options: Options, signal: AbortSignal): Promise<Reply> {
  const addresses = await Promise.race([
    lookup(url.hostname, { all: true, family: 4 }),
    new Promise<never>((_, reject) =>
      signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
    ),
  ])
  if (!addresses.length || addresses.some((a) => !allowedAddress(a.address)))
    throw new SourceError('Feed DNS must resolve exclusively to public IPv4 addresses.')
  const body = options.form?.toString()
  return new Promise<Reply>((resolve, reject) => {
    const req = request(
      {
        signal,
        agent: false,
        hostname: addresses[0].address,
        servername: url.hostname,
        path: url.pathname + url.search,
        method: body ? 'POST' : 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Siftwake/1.0',
          ...options.headers,
          Host: url.hostname,
          ...(body
            ? {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Content-Length': Buffer.byteLength(body),
              }
            : {}),
        },
      },
      (res) => {
        const buffers: Buffer[] = []
        let size = 0
        res.on('error', reject)
        res.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > 2_500_000) {
            reject(new SourceError('Feed page too large. Reduce page size.'))
            res.destroy()
            return
          }
          buffers.push(chunk)
        })
        res.on('end', () =>
          resolve({
            body: Buffer.concat(buffers).toString('utf8'),
            status: res.statusCode ?? 0,
            retryAfter: res.headers['retry-after'],
          }),
        )
      },
    )
    req.on('error', reject)
    req.end(body)
  })
}

function retryMilliseconds(header: string | undefined) {
  if (!header) return undefined
  if (/^\d+$/.test(header)) return Number(header) * 1000
  const date = Date.parse(header)
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined
}

export function createTransport(fetchPage = download, wait = (ms: number) => delay(ms)): Send {
  const deadline = Date.now() + 45_000
  let requests = 0
  return async (url, options = {}) => {
    if (!allowedEndpoint(url)) throw new SourceError('Only public HTTPS endpoints on port 443 are allowed.')
    for (let attempt = 1; attempt <= 3; attempt++) {
      const timeLeft = deadline - Date.now()
      if (timeLeft < 1 || ++requests > 30)
        throw new SourceError('Request budget reached. Narrow the feed or use a backfill.')
      let res: Reply
      try {
        res = await fetchPage(url, options, AbortSignal.timeout(Math.min(timeLeft, 10_000)))
      } catch (error) {
        if (error instanceof SourceError) throw error
        res = { body: '', status: 0 }
      }
      if (res.status >= 200 && res.status < 300) {
        if (options.format === 'rss') return res.body
        try {
          return JSON.parse(res.body)
        } catch {
          throw new SourceError('Feed did not return valid JSON.')
        }
      }
      const transient = [0, 408, 429, 500, 502, 503, 504].includes(res.status)
      const ms = retryMilliseconds(res.retryAfter) ?? 500 * 2 ** (attempt - 1)
      if (!transient || attempt === 3 || ms > 5_000)
        throw new SourceError(
          res.status
            ? 'Provider returned HTTP ' + res.status + '. Check feed access and limits.'
            : 'Could not reach the provider. Check network and credentials.',
        )
      await wait(ms)
    }
  }
}
