import { normalizeSiteUrl } from './site'

export type DomainCandidate = { name: string; url: string }
export type DomainVerdict = {
  status: 'directory_match' | 'directory_mismatch' | 'unverified'
  source?: string
}
export type DomainVerifier = (
  candidates: readonly DomainCandidate[],
  signal?: AbortSignal,
) => Promise<DomainVerdict[]>
type Dependencies = { fetch?: typeof fetch; timeoutMs?: number; now?: () => number }

const endpoint = 'https://www.wikidata.org/w/api.php'
const maximumCandidates = 5
const maximumResults = 5
const maximumEntities = maximumCandidates * maximumResults
const companyOrSoftware = new Set(['Q4830453', 'Q783794', 'Q891723', 'Q7397', 'Q166142'])
const unknown = (): DomainVerdict => ({ status: 'unverified' })
const object = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
const normalizedName = (value: string) =>
  value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
const itemId = (value: unknown): value is string =>
  typeof value === 'string' && /^Q[1-9]\d{0,12}$/.test(value)

function publicWebsite(value: unknown, allowLegacyHttp = false) {
  if (typeof value !== 'string' || value.length > 2048) return undefined
  try {
    const url = new URL(value)
    // Legacy directory HTTP URLs are metadata only. No company URL is requested.
    if (allowLegacyHttp && url.protocol === 'http:') url.protocol = 'https:'
    if (url.protocol !== 'https:') return undefined
    return new URL(normalizeSiteUrl(url.href))
  } catch {
    return undefined
  }
}

async function json(response: Response, limit: number, signal: AbortSignal) {
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel().catch(() => {})
    throw new Error('Directory response unavailable')
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  try {
    for (;;) {
      signal.throwIfAborted()
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > limit) throw new Error('Directory response exceeded its limit')
      chunks.push(value)
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
  } finally {
    await reader.cancel().catch(() => {})
  }
}

function exactIdentity(entity: Record<string, unknown>, name: string) {
  const labels = object(entity.labels)
  const aliases = object(entity.aliases)
  const label = object(labels?.en)?.value
  const alternatives = Array.isArray(aliases?.en) ? aliases.en : []
  if (alternatives.length > 100) return false
  return [label, ...alternatives.map((alias) => object(alias)?.value)].some(
    (value) => typeof value === 'string' && value.length <= 240 && normalizedName(value) === name,
  )
}

function claimValue(claim: unknown) {
  return object(object(object(claim)?.mainsnak)?.datavalue)?.value
}

function canonicalWebsites(entity: Record<string, unknown>, now: number) {
  const claims = object(entity.claims)
  const kinds = Array.isArray(claims?.P31) ? claims.P31 : []
  if (!kinds.some((claim) => companyOrSoftware.has(String(object(claimValue(claim))?.id)))) return undefined
  const websites = Array.isArray(claims?.P856) ? claims.P856 : []
  if (!websites.length || websites.length > 30) return undefined
  const urls: URL[] = []
  for (const value of websites) {
    const claim = object(value)
    if (!claim || claim.rank === 'deprecated') continue
    if (!['normal', 'preferred'].includes(String(claim.rank))) return undefined
    const qualifiers = object(claim.qualifiers)
    const ends = qualifiers?.P582
    if (ends !== undefined) {
      if (!Array.isArray(ends) || !ends.length) return undefined
      const dates = ends.map((end) => {
        const time = object(object(object(end)?.datavalue)?.value)?.time
        return typeof time === 'string' ? Date.parse(time.replace(/^\+/, '')) : NaN
      })
      if (dates.some((date) => !Number.isFinite(date))) return undefined
      if (dates.some((date) => date <= now)) continue
    }
    const url = publicWebsite(claimValue(claim), true)
    if (!url) return undefined
    urls.push(url)
  }
  return urls.length ? urls : undefined
}

function compareHosts(candidate: URL, canonical: URL[]): DomainVerdict['status'] {
  const host = (url: URL) => url.hostname.replace(/^www\./, '')
  const current = host(candidate)
  let uncertain = false
  for (const website of canonical) {
    const official = host(website)
    if (current === official || current.endsWith('.' + official)) {
      // A path-scoped directory URL can identify a project on a shared host.
      // Host equality alone cannot corroborate a different project there.
      const path = website.pathname.replace(/\/$/, '')
      if (!path || candidate.pathname === path || candidate.pathname.startsWith(path + '/'))
        return 'directory_match'
      uncertain = true
    } else if (official.endsWith('.' + current)) uncertain = true
    else {
      const left = current.split('.').reverse()
      const right = official.split('.').reverse()
      // Without a public-suffix database, shared parent/sibling hosts are
      // deliberately unresolved, never converted into an ownership match.
      if (left[0] === right[0] && left[1] === right[1]) uncertain = true
    }
  }
  return uncertain ? 'unverified' : 'directory_mismatch'
}

/** A bounded directory cross-check, not an ownership or fraud determination. */
export function createDomainVerifier(dependencies: Dependencies = {}): DomainVerifier {
  return async (candidates, externalSignal) => {
    const fallback = candidates.map(unknown)
    if (!candidates.length || externalSignal?.aborted) return fallback
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let abort: (() => void) | undefined
    let requests = 0
    const request = async (params: Record<string, string>, limit: number) => {
      controller.signal.throwIfAborted()
      if (++requests > maximumCandidates + 1) throw new Error('Directory request budget exhausted')
      const url = new URL(endpoint)
      url.search = new URLSearchParams({ format: 'json', maxlag: '5', ...params }).toString()
      const response = await (dependencies.fetch ?? fetch)(url, {
        method: 'GET',
        redirect: 'error',
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Siftwake/1.0 (+https://siftwake.vercel.app/; public directory corroboration)',
        },
      })
      const payload = object(await json(response, limit, controller.signal))
      if (!payload || payload.error) throw new Error('Directory response unavailable')
      return payload
    }
    const work = async () => {
      const selected = candidates.slice(0, maximumCandidates)
      const searches: { ids: string[]; complete: boolean }[] = selected.map(() => ({
        ids: [],
        complete: false,
      }))
      let next = 0
      await Promise.all(
        Array.from({ length: Math.min(2, selected.length) }, async () => {
          for (;;) {
            const index = next++
            if (index >= selected.length || controller.signal.aborted) return
            const candidate = selected[index]
            if (
              !candidate ||
              typeof candidate.name !== 'string' ||
              candidate.name.length > 120 ||
              normalizedName(candidate.name).length < 2 ||
              !publicWebsite(candidate.url)
            )
              continue
            try {
              const payload = await request(
                {
                  action: 'wbsearchentities',
                  search: candidate.name,
                  language: 'en',
                  uselang: 'en',
                  type: 'item',
                  limit: String(maximumResults),
                },
                100_000,
              )
              if (
                !Array.isArray(payload.search) ||
                payload.search.length > maximumResults ||
                payload['search-continue'] !== undefined
              )
                continue
              const ids = payload.search.map((item) => object(item)?.id)
              if (ids.every(itemId)) searches[index] = { ids, complete: true }
            } catch {
              // Missing or unavailable directory evidence is never a mismatch.
            }
          }
        }),
      )
      const ids = [...new Set(searches.flatMap((search) => search.ids))]
      if (!ids.length || ids.length > maximumEntities || controller.signal.aborted) return fallback
      const payload = await request(
        { action: 'wbgetentities', ids: ids.join('|'), props: 'labels|aliases|claims', languages: 'en' },
        1_500_000,
      )
      const entities = object(payload.entities)
      if (!entities || controller.signal.aborted) return fallback
      return candidates.map((candidate, index): DomainVerdict => {
        const search = searches[index]
        const candidateUrl = publicWebsite(candidate.url)
        if (!search?.complete || !candidateUrl) return unknown()
        const fetched = search.ids.map((id) => {
          const entity = object(entities[id])
          return entity?.id === id ? entity : undefined
        })
        if (fetched.some((entity) => !entity || 'missing' in entity || 'redirects' in entity))
          return unknown()
        const exact = fetched.filter((entity) => exactIdentity(entity!, normalizedName(candidate.name)))
        // Same-label homonyms, including company/product ambiguity, stay unresolved.
        if (exact.length !== 1) return unknown()
        const entity = exact[0]!
        if (!itemId(entity.id) || !search.ids.includes(entity.id)) return unknown()
        const websites = canonicalWebsites(entity, (dependencies.now ?? Date.now)())
        if (!websites) return unknown()
        const status = compareHosts(candidateUrl, websites)
        return status === 'unverified'
          ? unknown()
          : { status, source: 'https://www.wikidata.org/wiki/' + entity.id }
      })
    }
    try {
      const timeout = new Promise<DomainVerdict[]>((resolve) => {
        abort = () => {
          controller.abort()
          resolve(fallback)
        }
        externalSignal?.addEventListener('abort', abort, { once: true })
        timer = setTimeout(abort, Math.max(1, Math.min(12_000, dependencies.timeoutMs ?? 12_000)))
        if (externalSignal?.aborted) abort()
      })
      return await Promise.race([work(), timeout])
    } catch {
      return fallback
    } finally {
      if (timer) clearTimeout(timer)
      if (abort) externalSignal?.removeEventListener('abort', abort)
      controller.abort()
    }
  }
}

export const verifyCompetitorDomains = createDomainVerifier()
