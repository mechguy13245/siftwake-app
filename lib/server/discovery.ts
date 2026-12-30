import { randomUUID } from 'node:crypto'
import { researchCompetitors, CompetitorResearchError } from '../discovery/intelligence'
import { normalizeSiteUrl, readSite, SiteReadError, type SitePage } from '../discovery/site'
import type { Discovery, DiscoveryCoverage, SiteChange, SiteSnapshot } from '../discovery/types'
import { expect, type State } from './db'
import { day } from './example'
import { z } from 'zod'
import { approvedConfig, name } from './research'
import { withDiscoveryTrace, discoveryFailureCode, type DiscoveryDiagnostics } from '../mastra/discovery'

type Dependencies = {
  read?: typeof readSite
  research?: typeof researchCompetitors
  now?: () => number
}
const instant = (now: number) => new Date(now).toISOString()
const host = (url: string) => new URL(url).hostname.replace(/^www\./, '')
const sameSite = (a: string, b: string) => host(a) === host(b)
const excerpt = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 360)
const safeError = (error: unknown) =>
  error instanceof SiteReadError || error instanceof CompetitorResearchError
    ? error.message
    : 'This source could not be checked. Please try again later.'

function recordDiscovery(w: State, run: DiscoveryDiagnostics) {
  w.discoveryRuns = [
    run,
    ...(w.discoveryRuns || []).filter((item) => Date.parse(item.startedAt) > Date.now() - 30 * day),
  ].slice(0, 20)
}

// Account-wide reservations are saved under a separate account lease before any
// paid request. Failed attempts count too, including requests interrupted by a restart.
export function reserveDiscovery(w: State, owned: State[], now = Date.now()) {
  const recent = (attempts: string[] = []) => attempts.filter((at) => now - Date.parse(at) < day)
  const attempts = recent(w.discoveryAttempts)
  expect(
    !attempts.some((at) => now - Date.parse(at) < 5 * 60000),
    'Please wait five minutes between competitor searches in this workspace.',
    429,
  )
  expect(
    attempts.length < 3,
    'This workspace has used its three competitor searches for today. Website monitoring continues automatically.',
    429,
  )
  const total = owned
    .filter((item) => item.id !== w.id)
    .reduce((sum, item) => sum + recent(item.discoveryAttempts).length, attempts.length)
  expect(
    total < 10,
    'Your account has used its ten competitor searches for today. Website monitoring continues automatically.',
    429,
  )
  w.discoveryAttempts = [...attempts, instant(now)]
}

export function discoveryDue(w: State, now = Date.now()) {
  if (w.demo || !w.discovery?.monitoring || !w.discovery.nextCheck) return false
  // Hobby cron may arrive earlier within its hour than yesterday's run.
  if (process.env.HELION_SCHEDULER === 'vercel')
    return w.discovery.lastChecked.slice(0, 10) !== instant(now).slice(0, 10)
  return Date.parse(w.discovery.nextCheck) <= now
}

function coverage(w: State, successful: number, attempted: number): DiscoveryCoverage[] {
  const d = w.discovery!
  const reddit = w.sources.filter((s) => s.provider === 'reddit' && s.enabled && approvedConfig(w, s))
  const current = reddit.filter(
    (s) => s.lastSuccess && !s.lastError && Date.now() - Date.parse(s.lastSuccess) < 2 * day,
  )
  return [
    {
      id: 'websites',
      label: 'Product websites',
      status: successful === attempted && attempted > 0 ? 'active' : successful ? 'partial' : 'blocked',
      detail: `${successful} of ${attempted} monitored pages read in this check. Public product, feature and pricing text is compared daily. Restricted pages are skipped. Website claims do not establish product quality or customer sentiment.`,
    },
    {
      id: 'search',
      label: 'Competitor discovery',
      status: d.lastDiscovered ? (d.researchStatus === 'partial' ? 'partial' : 'active') : 'blocked',
      detail: d.lastDiscovered
        ? [
            'Live web search completed.',
            d.researchStatus === 'partial'
              ? 'Some competitor details could not be verified, so only supported results are shown.'
              : '',
            d.targetSource === 'indexed'
              ? 'Your website could not be read directly, so indexed official sources were used to identify your product.'
              : '',
            'Daily checks reread the saved websites without repeating the search.',
          ]
            .filter(Boolean)
            .join(' ')
        : 'A grounded competitor search has not completed yet.',
    },
    {
      id: 'reddit',
      label: 'Reddit feedback',
      status: current.length || reddit.length ? 'partial' : 'not-connected',
      detail: current.length
        ? `Approved feeds have synced for ${current.map((s) => s.product).join(', ')}. Their evidence appears in Evidence; this does not cover every competitor or all Reddit discussions.`
        : reddit.length
          ? 'Approved Reddit feeds are configured, but current feedback has not synced successfully. Check Sources.'
          : 'No approved Reddit feed is connected. No Reddit complaints, reviews or sentiment are being collected or monitored.',
      links: d.competitors.slice(0, 5).map((c) => ({
        label: `Search Reddit for ${c.name}`,
        url: 'https://www.reddit.com/search/?q=' + encodeURIComponent(c.name),
      })),
    },
    {
      id: 'meta',
      label: 'Meta ads',
      status: 'not-connected',
      detail:
        'Automated Meta ad collection is not connected. These links open public Ad Library searches; they are not collected ads or confirmation that a competitor is advertising.',
      links: d.competitors.slice(0, 5).map((c) => ({
        label: `${c.name} in Ad Library`,
        url:
          'https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=ALL&q=' +
          encodeURIComponent(c.name) +
          '&search_type=keyword_unordered',
      })),
    },
  ]
}

export function changedPage(previous: SiteSnapshot, current: SiteSnapshot): SiteChange | undefined {
  const lines = (text: string) =>
    text
      .split(/\n+/)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
  const before = lines(previous.text),
    after = lines(current.text)
  // Layout and whitespace differences alone are not product changes.
  const normalize = (text: string[]) => text.join(' ').replace(/\s+/g, ' ')
  if (normalize(before) === normalize(after)) return undefined
  const oldLines = new Set(before),
    newLines = new Set(after)
  const removed = before.filter((line) => !newLines.has(line))
  const added = after.filter((line) => !oldLines.has(line))
  if (!removed.length && !added.length) return undefined
  return {
    id: randomUUID(),
    product: current.product,
    title: /\/(?:pricing|plans)(?:\/|$)/i.test(new URL(current.url).pathname)
      ? 'Pricing page text changed'
      : 'Product website text changed',
    before: excerpt(removed.join(' ')) || 'No corresponding text in the previous check.',
    after: excerpt(added.join(' ')) || 'The previous text is no longer present on this page.',
    url: current.url,
    detectedAt: current.fetchedAt,
  }
}

type ReadResult = { product: string; url: string; page?: SitePage; error?: string }
async function readPages(targets: { product: string; url: string }[], read: typeof readSite) {
  // At most six different product sites at a time, with one request chain per site.
  return Promise.all(
    targets.map(async (target): Promise<ReadResult> => {
      try {
        return { ...target, page: await read(target.url) }
      } catch (error) {
        return { ...target, error: safeError(error) }
      }
    }),
  )
}

function savePages(w: State, results: ReadResult[], now: number, reset = false) {
  const d = w.discovery!
  const old = reset ? [] : w.discoverySnapshots || []
  const kept = new Map(old.map((page) => [page.url, page]))
  const changes: SiteChange[] = []
  for (const result of results) {
    if (!result.page) continue
    const page: SiteSnapshot = {
      product: result.product,
      url: result.url,
      title: result.page.title,
      text: result.page.text.slice(0, 12000),
      fetchedAt: result.page.fetchedAt,
    }
    const previous = kept.get(page.url)
    if (previous) {
      const change = changedPage(previous, page)
      if (change) changes.push(change)
    }
    kept.set(page.url, page)
  }
  const targets = new Set(results.map((result) => result.url))
  w.discoveryTargets = results.map(({ product, url }) => ({ product, url })).slice(0, 10)
  w.discoverySnapshots = [...kept.values()].filter((page) => targets.has(page.url)).slice(0, 10)
  d.changes = [...changes, ...(reset ? [] : d.changes)]
    .filter((change) => now - Date.parse(change.detectedAt) <= 90 * day)
    .slice(0, 50)
  const record = (subject: { name: string; checkedAt?: string; error?: string }, home: string) => {
    const matches = results.filter((result) => result.product === subject.name)
    const failed = matches.find((result) => result.error)
    if (failed) subject.error = failed.error
    else delete subject.error
    const homepage = matches.find((result) => result.url === home && result.page)
    if (homepage?.page) subject.checkedAt = homepage.page.fetchedAt
  }
  record(d.profile, d.url)
  for (const competitor of d.competitors) record(competitor, competitor.url)
  const successful = results.filter((result) => result.page).length
  d.coverage = coverage(w, successful, results.length)
  d.status =
    successful === results.length
      ? d.researchStatus === 'partial'
        ? 'partial'
        : 'ready'
      : successful
        ? 'partial'
        : 'failed'
  d.error =
    successful === results.length
      ? d.researchStatus === 'partial'
        ? 'Some competitor details could not be verified. The supported results are shown below.'
        : undefined
      : `${results.length - successful} monitored page${results.length - successful === 1 ? '' : 's'} could not be read. Earlier observations remain dated to their original check; failed reads do not count as changes.`
  d.lastChecked = instant(now)
  d.nextCheck = d.monitoring ? instant(now + day) : undefined
}

export function watchlistEntry(existing: State['product']['competitors'] = []) {
  const urls = existing.flatMap((item) => (item.url ? [item.url] : []))
  return z.object({
    name: existing.length ? name.or(z.enum(existing.map((item) => item.name))) : name,
    job: z.string().trim().max(240),
    url: z
      .string()
      .url()
      .refine((value) => {
        const url = URL.parse(value)
        return (
          url?.protocol === 'https:' &&
          !url.password &&
          !url.username &&
          (value.length <= 500 || urls.includes(value))
        )
      })
      .optional(),
  })
}
const importedEntry = watchlistEntry()

function updateWatchlist(w: State) {
  const d = w.discovery!
  // Product-bound imports and feeds keep their exact names. Discovery can name a
  // previously empty project without breaking any existing evidence relationship.
  const profile = name.safeParse(d.profile.name)
  if (
    profile.success &&
    !w.evidence.length &&
    w.sources.every((s) => s.provider === 'manual') &&
    !w.product.competitors.some((item) => item.name.toLowerCase() === profile.data.toLowerCase())
  )
    w.product.name = profile.data
  if (!w.product.question || /^(?:https?:\/\/)?[\w.-]+\.[a-z]{2,}\/?$/i.test(w.product.question.trim()))
    w.product.question = 'Which competitor product and pricing changes should we investigate next?'
  const names = new Set([
    w.product.name.toLowerCase(),
    ...w.product.competitors.map((c) => c.name.toLowerCase()),
  ])
  for (const competitor of d.competitors) {
    if (names.has(competitor.name.toLowerCase()) || w.product.competitors.length >= 50) continue
    const entry = importedEntry.safeParse({
      name: competitor.name,
      url: competitor.url,
      job: competitor.reason.slice(0, 240),
    })
    if (!entry.success) continue
    w.product.competitors.push(entry.data)
    names.add(entry.data.name.toLowerCase())
  }
}

export async function discover(w: State, input: string, dependencies: Dependencies = {}) {
  const read = dependencies.read || readSite
  const research = dependencies.research || researchCompetitors
  const now = (dependencies.now || Date.now)()
  const url = normalizeSiteUrl(input)
  const previous = w.discovery
  const reset = !previous || !sameSite(previous.url, url)
  await withDiscoveryTrace(
    'discovery',
    async (trace) => {
      try {
        let target: SitePage
        let targetError: string | undefined
        try {
          target = await trace.stage('target_read', async (stage) => {
            const page = await read(url)
            stage.metrics({ pageCount: 1 })
            return page
          })
        } catch (error) {
          targetError = safeError(error)
          // A restricted or unreadable website is not a license to bypass it. Search
          // must independently establish the product from indexed official sources.
          target = { url, title: host(url), description: '', text: '', links: [], fetchedAt: instant(now) }
        }
        const result = await research(target, { trace })
        const productName = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
        if (
          (w.evidence.length || w.sources.some((s) => s.provider !== 'manual')) &&
          productName(w.product.name) !== productName(result.profile.name)
        )
          await trace.stage(
            'report_validation',
            async () => {
              throw Object.assign(
                new SiteReadError(
                  'This website identifies a different product from the one linked to your evidence or feeds. Start a new workspace for this product.',
                ),
                { code: 'profile_unverified' },
              )
            },
            'profile_unverified',
          )
        const competitors = result.competitors.slice(0, 5)
        const homes: ReadResult[] = await trace.stage('competitor_read', async (stage) => {
          const results: ReadResult[] = [
            {
              product: result.profile.name,
              url,
              ...(targetError ? { error: targetError } : { page: target }),
            },
            ...(await readPages(
              competitors.map((c) => ({ product: c.name, url: c.url })),
              read,
            )),
          ]
          stage.metrics({
            pageCount: results.filter((item) => item.page).length,
            failedPageCount: results.filter((item) => !item.page).length,
          })
          if (results.some((item) => !item.page)) stage.failed('read_failed')
          return results
        })
        // Follow one useful pricing/product/release page per site, at most four in total.
        const extra = homes
          .flatMap((home) => {
            const links = home.page?.links || []
            const link =
              links.find((link) => /\/(?:pricing|plans)(?:\/|$)/i.test(new URL(link.url).pathname)) ||
              links.find((link) =>
                /\/(?:product|products|features|changelog|releases|updates)(?:\/|$)/i.test(
                  new URL(link.url).pathname,
                ),
              )
            return link && !homes.some((item) => item.url === link.url)
              ? [{ product: home.product, url: link.url }]
              : []
          })
          .slice(0, 4)
        const pages = [
          ...homes,
          ...(extra.length
            ? await trace.stage('competitor_read', async (stage) => {
                const results = await readPages(extra, read)
                stage.metrics({
                  pageCount: results.filter((item) => item.page).length,
                  failedPageCount: results.filter((item) => !item.page).length,
                })
                if (results.some((item) => !item.page)) stage.failed('read_failed')
                return results
              })
            : []),
        ]
        w.discovery = {
          url,
          profile: result.profile,
          competitors,
          status: 'ready',
          monitoring: previous?.lastDiscovered ? previous.monitoring : true,
          observations: result.observations.map((observation) => ({
            ...observation,
            id: randomUUID(),
            observedAt: instant(now),
          })),
          changes: reset ? [] : previous.changes,
          coverage: [],
          lastChecked: instant(now),
          lastDiscovered: instant(now),
          targetSource: result.diagnostics?.targetSource || (targetError ? 'indexed' : 'website'),
          researchStatus: result.diagnostics?.status === 'partial' ? 'partial' : 'complete',
        }
        savePages(w, pages, now, reset)
        // A verified search remains useful even if every direct website read is
        // restricted. It has no monitoring baseline until a page can be read.
        if (w.discovery.status === 'failed') w.discovery.status = 'partial'
        if (w.discovery.status === 'partial')
          trace.outcome('partial', pages.some((item) => !item.page) ? 'read_failed' : 'research_partial')
        updateWatchlist(w)
      } catch (error) {
        trace.outcome(
          'failed',
          discoveryFailureCode(error, error instanceof SiteReadError ? 'read_failed' : 'internal_error'),
        )
        // A failed rescan never replaces a previously verified landscape or baseline.
        if (previous?.lastDiscovered) {
          previous.error = safeError(error)
          previous.status = 'partial'
        } else {
          w.discovery = {
            url,
            status: 'failed',
            profile: {
              name: host(url),
              url,
              summary: 'Research has not completed yet.',
              category: 'Not yet identified',
              audience: '',
            },
            competitors: [],
            observations: [],
            changes: [],
            coverage: [],
            monitoring: false,
            lastChecked: instant(now),
            error: safeError(error),
          }
          w.discovery.coverage = coverage(w, 0, 1)
        }
      }
    },
    (run) => recordDiscovery(w, run),
  )
}

export async function checkDiscovery(w: State, dependencies: Dependencies = {}) {
  const d = w.discovery
  if (!d || !d.lastDiscovered || w.demo) return
  const now = (dependencies.now || Date.now)()
  const targets = new Map<string, { product: string; url: string }>()
  for (const page of w.discoveryTargets || w.discoverySnapshots || [])
    targets.set(page.url, { product: page.product, url: page.url })
  targets.set(d.url, { product: d.profile.name, url: d.url })
  for (const competitor of d.competitors)
    targets.set(competitor.url, { product: competitor.name, url: competitor.url })
  const all = [...targets.values()].slice(0, 10)
  // Separate batches prevent parallel requests to a vendor's home and pricing pages.
  const homes = all.filter((page) => page.url === d.url || d.competitors.some((c) => c.url === page.url))
  const secondary = all.filter((page) => !homes.includes(page))
  const read = dependencies.read || readSite
  await withDiscoveryTrace(
    'monitoring',
    async (trace) => {
      const results = await trace.stage('monitoring_read', async (stage) => {
        const items = [...(await readPages(homes, read)), ...(await readPages(secondary, read))]
        stage.metrics({
          pageCount: items.filter((item) => item.page).length,
          failedPageCount: items.filter((item) => !item.page).length,
        })
        if (items.some((item) => !item.page)) stage.failed('read_failed')
        return items
      })
      await trace.stage('change_detection', async (stage) => {
        const previousIds = new Set(d.changes.map((change) => change.id))
        savePages(w, results, now)
        stage.metrics({ changeCount: d.changes.filter((change) => !previousIds.has(change.id)).length })
      })
      const failed = results.filter((item) => !item.page).length
      if (failed) trace.outcome(failed === results.length ? 'failed' : 'partial', 'read_failed')
    },
    (run) => recordDiscovery(w, run),
  )
}
