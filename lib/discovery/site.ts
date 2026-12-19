import { lookup } from 'node:dns/promises'
import { request } from 'node:https'
import { Parser } from 'htmlparser2'
import { allowedAddress, allowedEndpoint } from '../connectors/http'
import { redact } from '../connectors/records'

export type SitePage = {
  url: string
  title: string
  description: string
  text: string
  links: { url: string; label: string }[]
  fetchedAt: string
}

export class SiteReadError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SiteReadError'
  }
}

const pageLimit = 1_500_000
const robotsLimit = 512 * 1024
const agent = 'Siftwake/1.0 (+https://siftwake.vercel.app/; competitor website research)'
const redirects = new Set([301, 302, 303, 307, 308])

export function normalizeSiteUrl(input: string) {
  if (typeof input !== 'string' || input.length > 2048 || /[\u0000-\u0020\\]/.test(input.trim()))
    throw new SiteReadError('Enter a public website address, such as example.com.')
  try {
    const value = input.trim()
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : 'https://' + value)
    url.search = ''
    url.hash = ''
    if (!allowedEndpoint(url)) throw new Error()
    return url.href
  } catch {
    throw new SiteReadError('Use a public HTTPS website without a password or a custom port.')
  }
}

const compact = (text: string) => redact(text).replace(/\s+/g, ' ').trim()
const hardHidden = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'svg',
  'canvas',
  'iframe',
  'form',
  'textarea',
  'input',
  'button',
  'select',
])
const textHidden = new Set(['head', 'nav', 'footer', 'aside'])
const blocks = new Set([
  'p',
  'div',
  'main',
  'article',
  'section',
  'li',
  'br',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
])

export function parseSite(html: string, input: string, fetchedAt = new Date().toISOString()): SitePage {
  const url = normalizeSiteUrl(input)
  const origin = new URL(url).origin
  let title = ''
  let fallbackTitle = ''
  let description = ''
  let fallbackDescription = ''
  let text = ''
  let noFollow = false
  const links = new Map<string, string>()
  const stack: {
    tag: string
    hard: boolean
    hidden: boolean
    title: boolean
    anchor?: { url: string; label: string }
  }[] = []
  const parser = new Parser(
    {
      onopentag(tag, attributes) {
        const parent = stack.at(-1)
        const hard =
          !!parent?.hard ||
          hardHidden.has(tag) ||
          'hidden' in attributes ||
          attributes['aria-hidden'] === 'true' ||
          /(?:^|\s)(?:hidden|sr-only)(?:\s|$)/.test(attributes.class || '') ||
          /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(attributes.style || '')
        const hidden = hard || !!parent?.hidden || textHidden.has(tag)
        const frame: (typeof stack)[number] = { tag, hard, hidden, title: tag === 'title' && !hard }
        if (tag === 'meta') {
          const name = (attributes.name || attributes.property || '').toLowerCase()
          const content = compact(attributes.content || '')
          if (name === 'description' && !description) description = content.slice(0, 600)
          if (name === 'og:description' && !fallbackDescription) fallbackDescription = content.slice(0, 600)
          if (name === 'og:title' && !fallbackTitle) fallbackTitle = content.slice(0, 240)
          if (
            ['robots', 'siftwake'].includes(name) &&
            /(?:^|[,\s])(?:nofollow|none)(?:$|[,\s])/i.test(content)
          )
            noFollow = true
        }
        if (
          tag === 'a' &&
          !hard &&
          attributes.href &&
          !/(?:^|\s)nofollow(?:\s|$)/i.test(attributes.rel || '')
        ) {
          try {
            const target = normalizeSiteUrl(new URL(attributes.href, url).href)
            if (
              new URL(target).origin === origin &&
              target !== url &&
              !/\.(?:png|jpe?g|gif|webp|svg|ico|pdf|zip|mp4|mp3|woff2?)(?:$|\/)/i.test(
                new URL(target).pathname,
              )
            )
              frame.anchor = { url: target, label: compact(attributes['aria-label'] || '').slice(0, 160) }
          } catch {}
        }
        stack.push(frame)
        if (!hidden && blocks.has(tag) && text.length < 60000) text += '\n'
      },
      ontext(chunk) {
        const frame = stack.at(-1)
        if (frame?.title && title.length < 2000) title += chunk
        if (!frame?.hard) {
          const anchor = stack.findLast((entry) => entry.anchor)?.anchor
          if (anchor && anchor.label.length < 300) anchor.label += ' ' + chunk
        }
        if (!frame?.hidden && text.length < 60000) text += chunk
      },
      onclosetag(tag) {
        const frame = stack.pop()
        if (frame?.anchor && links.size < 200 && !links.has(frame.anchor.url))
          links.set(frame.anchor.url, compact(frame.anchor.label).slice(0, 160))
        if (!frame?.hidden && blocks.has(tag) && text.length < 60000) text += '\n'
      },
    },
    { decodeEntities: true },
  )
  parser.end(html)
  const visible = text.split(/\n+/).map(compact).filter(Boolean).join('\n').slice(0, 12000).trim()
  const titleText = compact(title).slice(0, 240) || fallbackTitle || new URL(url).hostname
  const descriptionText = description || fallbackDescription
  const priority = (link: string) =>
    /\/(?:pricing|plans|features|product|products|changelog|changes|updates|releases|blog|docs|solutions)(?:\/|$)/i.test(
      new URL(link).pathname,
    )
      ? 0
      : 1
  return {
    url,
    title: titleText,
    description: descriptionText,
    text: visible || [titleText, descriptionText].filter(Boolean).join('\n'),
    links: noFollow
      ? []
      : [...links]
          .sort((a, b) => priority(a[0]) - priority(b[0]))
          .slice(0, 40)
          .map(([url, label]) => ({ url, label: label || new URL(url).pathname })),
    fetchedAt,
  }
}

// Compare percent-encoded paths without turning reserved characters into separators.
const robotPath = (path: string) =>
  path
    .replace(/[^\x21-\x7e]/gu, (part) => encodeURIComponent(part))
    .replace(/%[\da-f]{2}/gi, (part) => {
      const char = String.fromCharCode(parseInt(part.slice(1), 16))
      return /[a-z\d._~-]/i.test(char) ? char : part.toUpperCase()
    })

function wildcardMatches(pattern: string, path: string) {
  const end = pattern.endsWith('$')
  const value = end ? pattern.slice(0, -1) : pattern + '*'
  let i = 0,
    j = 0,
    star = -1,
    match = 0
  while (j < path.length) {
    if (value[i] === path[j]) {
      i++
      j++
    } else if (value[i] === '*') {
      star = i++
      match = j
    } else if (star >= 0) {
      i = star + 1
      j = ++match
    } else return false
  }
  while (value[i] === '*') i++
  return i === value.length
}

export function robotsAllow(robots: string, input: string) {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[]; started: boolean }[] = []
  let group: (typeof groups)[number] | undefined
  for (const raw of robots.replace(/^\uFEFF/, '').split(/\r?\n|\r/)) {
    const line = raw.split('#', 1)[0].trim()
    if (!line || line.length > 8192) continue
    const separator = line.indexOf(':')
    if (separator < 0) continue
    const field = line.slice(0, separator).trim().toLowerCase()
    const value = line.slice(separator + 1).trim()
    if (field === 'user-agent') {
      if (!group || group.started) {
        group = { agents: [], rules: [], started: false }
        groups.push(group)
      }
      group.agents.push(value.toLowerCase().split('/')[0])
    } else if (group && ['allow', 'disallow'].includes(field)) {
      group.started = true
      if (value && value.length <= 4096 && /^[/*]/.test(value))
        group.rules.push({ allow: field === 'allow', path: robotPath(value) })
    }
  }
  const exact = groups.filter((item) => item.agents.includes('siftwake'))
  const applicable = exact.length ? exact : groups.filter((item) => item.agents.includes('*'))
  const url = new URL(input)
  const path = robotPath(url.pathname + url.search)
  let longest = -1,
    allowed = true
  for (const rule of applicable.flatMap((item) => item.rules)) {
    if (!wildcardMatches(rule.path, path)) continue
    const length = Buffer.byteLength(rule.path.replace(/\*/g, '').replace(/\$$/, ''))
    if (length > longest || (length === longest && rule.allow)) {
      longest = length
      allowed = rule.allow
    }
  }
  return allowed
}

export type SiteResponse = { status: number; body: string; headers?: Record<string, string | undefined> }
type Resolver = (hostname: string) => Promise<{ address: string }[]>
type Requester = (url: URL, address: string, signal: AbortSignal, maxBytes: number) => Promise<SiteResponse>

async function waitFor<T>(promise: Promise<T>, signal: AbortSignal) {
  signal.throwIfAborted()
  let listener: () => void
  const timeout = new Promise<never>((_, reject) => {
    listener = () => reject(new SiteReadError('The website took too long to respond. Try again later.'))
    signal.addEventListener('abort', listener, { once: true })
  })
  try {
    return await Promise.race([promise, timeout])
  } finally {
    signal.removeEventListener('abort', listener!)
  }
}

const requestPage: Requester = (url, address, signal, maxBytes) =>
  new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: address,
        servername: url.hostname,
        path: url.pathname + url.search,
        method: 'GET',
        signal,
        agent: false,
        headers: {
          Host: url.hostname,
          'User-Agent': agent,
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.8',
          'Accept-Encoding': 'identity',
        },
      },
      (res) => {
        if (Number(res.headers['content-length']) > maxBytes) {
          res.destroy()
          reject(new SiteReadError('The website response is too large for this research scan.'))
          return
        }
        const chunks: Buffer[] = []
        let size = 0
        res.on('error', reject)
        res.on('aborted', () =>
          reject(new SiteReadError('The website response was interrupted. Try again later.')),
        )
        res.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > maxBytes) {
            res.destroy()
            reject(new SiteReadError('The website response is too large for this research scan.'))
          } else chunks.push(chunk)
        })
        res.on('end', () =>
          resolve({
            status: res.statusCode || 0,
            body: Buffer.concat(chunks).toString('utf8'),
            headers: {
              location: res.headers.location,
              'content-type': res.headers['content-type'],
              'content-encoding': res.headers['content-encoding'],
            },
          }),
        )
      },
    )
    req.on('error', reject)
    req.end()
  })

export function createSiteReader(
  options: { resolve?: Resolver; request?: Requester; timeoutMs?: number; now?: () => number } = {},
) {
  const resolve = options.resolve || ((host: string) => lookup(host, { all: true, family: 4 }))
  const send = options.request || requestPage
  return async (input: string, cancellation?: AbortSignal): Promise<SitePage> => {
    cancellation?.throwIfAborted()
    let url = new URL(normalizeSiteUrl(input))
    const deadline = Date.now() + 30000
    let requests = 0
    const policies = new Map<string, string>()
    async function download(target: URL, limit: number) {
      if (!allowedEndpoint(target))
        throw new SiteReadError('The website redirects to an unsupported or private address.')
      if (++requests > 12 || Date.now() >= deadline)
        throw new SiteReadError(
          'The website exceeded this scan’s request budget. Try its direct public page.',
        )
      const timeout = AbortSignal.timeout(
        Math.max(1, Math.min(options.timeoutMs || 10000, 10000, deadline - Date.now())),
      )
      const signal = cancellation ? AbortSignal.any([timeout, cancellation]) : timeout
      try {
        const addresses = await waitFor(resolve(target.hostname), signal)
        if (!addresses.length || addresses.some(({ address }) => !allowedAddress(address)))
          throw new SiteReadError('The website must resolve only to public internet addresses.')
        const response = await waitFor(send(target, addresses[0].address, signal, limit), signal)
        if (Buffer.byteLength(response.body) > limit)
          throw new SiteReadError('The website response is too large for this research scan.')
        const encoding = response.headers?.['content-encoding']
        if (encoding && encoding !== 'identity')
          throw new SiteReadError('The website returned an unsupported response encoding.')
        return response
      } catch (error) {
        if (error instanceof SiteReadError) throw error
        throw new SiteReadError('Could not read the public website. Check the address or try again later.')
      }
    }
    async function policy(origin: string) {
      const cached = policies.get(origin)
      if (cached !== undefined) return cached
      let target = new URL('/robots.txt', origin)
      for (let hop = 0; hop <= 3; hop++) {
        const reply = await download(target, robotsLimit)
        if (redirects.has(reply.status)) {
          if (hop === 3 || !reply.headers?.location)
            throw new SiteReadError(
              'Could not verify the website’s crawl rules. Its robots.txt redirects too many times.',
            )
          target = new URL(normalizeSiteUrl(new URL(reply.headers.location, target).href))
          continue
        }
        if ([404, 410].includes(reply.status)) {
          policies.set(origin, '')
          return ''
        }
        if (reply.status === 401 || reply.status === 403)
          throw new SiteReadError(
            'The website blocks automated access to its crawl rules. This source was not collected.',
          )
        if (reply.status < 200 || reply.status >= 300)
          throw new SiteReadError('The website’s crawl rules are temporarily unavailable. Try again later.')
        if (/^\s*(?:<!doctype\s+html|<html)/i.test(reply.body))
          throw new SiteReadError(
            'The website returned an unreadable crawl policy. This source was not collected.',
          )
        policies.set(origin, reply.body)
        return reply.body
      }
      throw new SiteReadError('Could not verify the website’s crawl rules.')
    }
    for (let hop = 0; hop <= 3; hop++) {
      if (!robotsAllow(await policy(url.origin), url.href))
        throw new SiteReadError('This website’s crawl rules do not allow Siftwake to read this page.')
      const reply = await download(url, pageLimit)
      if (redirects.has(reply.status)) {
        if (hop === 3 || !reply.headers?.location)
          throw new SiteReadError('The website redirects too many times. Use its final public address.')
        url = new URL(normalizeSiteUrl(new URL(reply.headers.location, url).href))
        continue
      }
      if ([401, 403, 429].includes(reply.status))
        throw new SiteReadError('The website restricts automated access. This source was not collected.')
      if (reply.status < 200 || reply.status >= 300)
        throw new SiteReadError(
          'The public website returned HTTP ' + reply.status + '. Check the address or try again later.',
        )
      const type = reply.headers?.['content-type']?.split(';')[0].trim().toLowerCase()
      if (type && !['text/html', 'application/xhtml+xml'].includes(type))
        throw new SiteReadError('This address did not return a public HTML page.')
      const page = parseSite(reply.body, url.href, new Date((options.now || Date.now)()).toISOString())
      if (
        /^(?:just a moment[.!…]*|attention required[!]*|access denied|checking your browser|verify you are human)$/i.test(
          page.title,
        )
      )
        throw new SiteReadError('The website requires a browser verification. This source was not collected.')
      if (page.text.length < 30)
        throw new SiteReadError('This page has too little readable public content. Try the product homepage.')
      return page
    }
    throw new SiteReadError('Could not read the public website.')
  }
}

export const readSite = createSiteReader()
