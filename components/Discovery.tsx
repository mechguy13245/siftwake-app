import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Clock3,
  Globe2,
  Layers3,
  LoaderCircle,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Users2,
} from 'lucide-react'
import type { Act, Snapshot } from '../lib/types'
import type {
  DiscoveredCompetitor,
  DiscoveryCoverage,
  SiteChange,
  SiteObservation,
} from '../lib/discovery/types'
import { ErrorText, formatDate, initials } from './ui'
import { ResearchProgress } from './ResearchProgress'
import styles from './Discovery.module.css'

type View = 'overview' | 'competitors' | 'updates' | 'insights' | 'coverage'
const views: { id: View; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'competitors', label: 'Competitors' },
  { id: 'updates', label: 'Updates' },
  { id: 'insights', label: 'Product insights' },
  { id: 'coverage', label: 'Coverage' },
]
const coverageLabels: Record<DiscoveryCoverage['status'], string> = {
  active: 'Active',
  partial: 'Limited coverage',
  'not-connected': 'Not connected',
  blocked: 'Blocked',
}
const kindLabels = { positioning: 'Positioning', pricing: 'Pricing', feature: 'Feature', release: 'Release' }

function suggestedWebsite(data: Snapshot) {
  if (data.workspace.discovery?.url) return data.workspace.discovery.url
  return (
    [data.workspace.product.question, data.workspace.product.name]
      .find((value) => /^(?:https?:\/\/)?[a-z\d](?:[a-z\d.-]*\.)[a-z]{2,}(?:\/\S*)?$/i.test(value.trim()))
      ?.trim() ?? ''
  )
}
function domain(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
function excerpt(text: string, limit = 155) {
  if (text.length <= limit) return text
  const cut = text.slice(0, limit)
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), limit - 25)) + '…'
}
function checked(value?: string) {
  return value ? formatDate(value, true, true) : 'Not yet checked'
}
function SourceLink({ url, children }: { url: string; children: ReactNode }) {
  try {
    if (!['http:', 'https:'].includes(new URL(url).protocol)) return <span>{children}</span>
  } catch {
    return <span>{children}</span>
  }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer nofollow" className={styles.link}>
      {children} <ArrowUpRight size={13} aria-hidden />
    </a>
  )
}
function CompetitorCard({
  competitor,
  compact = false,
}: {
  competitor: DiscoveredCompetitor
  compact?: boolean
}) {
  return (
    <article className={styles.competitor} data-compact={compact || undefined}>
      <div className={styles.competitorTop}>
        <span className={styles.avatar} aria-hidden>
          {initials(competitor.name)}
        </span>
        <div className={styles.competitorName}>
          <h4>
            <SourceLink url={competitor.url}>{competitor.name}</SourceLink>
          </h4>
          <span className={styles.domain}>{domain(competitor.url)}</span>
        </div>
        <span className={styles.relationship} data-direct={competitor.relationship === 'direct'}>
          {competitor.relationship === 'direct' ? 'Direct' : 'Adjacent'}
        </span>
      </div>
      <p className={styles.reason}>{excerpt(competitor.reason, compact ? 115 : 180)}</p>
      <div className={styles.cardFoot}>
        <span
          className={styles.checkState}
          data-state={competitor.error ? 'partial' : competitor.checkedAt ? 'active' : 'pending'}
        >
          {competitor.error ? (
            <Clock3 size={12} aria-hidden />
          ) : competitor.checkedAt ? (
            <Check size={12} aria-hidden />
          ) : (
            <Clock3 size={12} aria-hidden />
          )}
          {competitor.error
            ? 'Page unavailable'
            : competitor.checkedAt
              ? 'Website checked'
              : 'Not yet checked'}
        </span>
        <details className={styles.cardDetails}>
          <summary>
            Research details <ChevronDown size={12} aria-hidden />
          </summary>
          <div className={styles.detailsBody}>
            <p>{competitor.reason}</p>
            <span className={styles.detailLabel}>Sources</span>
            <div className={styles.citations}>
              {competitor.citations.map((citation, i) => (
                <SourceLink key={citation.url + i} url={citation.url}>
                  {citation.title || 'Source ' + (i + 1)}
                </SourceLink>
              ))}
            </div>
            {competitor.domainVerification && (
              <p className={styles.verification}>
                {competitor.domainVerification.status === 'directory_match' &&
                competitor.domainVerification.source ? (
                  <>
                    Website also listed in{' '}
                    <SourceLink url={competitor.domainVerification.source}>Wikidata</SourceLink>. This
                    supports the match but does not prove ownership.
                  </>
                ) : (
                  'Suggested website; no unambiguous company-directory match was found.'
                )}
              </p>
            )}
            <p className={styles.verification}>
              {competitor.error
                ? 'Website check: ' + competitor.error
                : 'Website checked: ' + checked(competitor.checkedAt)}
            </p>
          </div>
        </details>
      </div>
    </article>
  )
}
function InsightCard({ observation }: { observation: SiteObservation }) {
  return (
    <article className={styles.observation}>
      <div className={styles.itemMeta}>
        <span className={styles.kind} data-kind={observation.kind}>
          {kindLabels[observation.kind]}
        </span>
        <span>{observation.product}</span>
      </div>
      <h4>{observation.title}</h4>
      <p>{excerpt(observation.detail, 180)}</p>
      <details className={styles.insightDetails}>
        <summary>
          View observation <ChevronDown size={12} aria-hidden />
        </summary>
        <p>{observation.detail}</p>
        <p className={styles.verification}>
          Vendor claim · Observed{' '}
          <time dateTime={observation.observedAt}>{checked(observation.observedAt)}</time>
        </p>
        <SourceLink url={observation.url}>View source</SourceLink>
      </details>
      <div className={styles.observationDate}>
        <span>Vendor claim</span>
        <time dateTime={observation.observedAt}>{formatDate(observation.observedAt, true)}</time>
      </div>
    </article>
  )
}
function ChangeCard({ change, compact = false }: { change: SiteChange; compact?: boolean }) {
  return (
    <article className={styles.change}>
      <div className={styles.itemMeta}>
        <span className={styles.changeDot} aria-hidden />
        <strong>{change.product}</strong>
        <time dateTime={change.detectedAt}>{formatDate(change.detectedAt, true)}</time>
      </div>
      <h4>{change.title}</h4>
      <details className={styles.changeDetails} open={compact ? undefined : true}>
        <summary>
          Compare change <ChevronDown size={12} aria-hidden />
        </summary>
        <dl className={styles.diff}>
          <div>
            <dt>Before</dt>
            <dd>{change.before}</dd>
          </div>
          <div>
            <dt>Now</dt>
            <dd>{change.after}</dd>
          </div>
        </dl>
        <p className={styles.verification}>Detected {checked(change.detectedAt)}</p>
        <SourceLink url={change.url}>View changed page</SourceLink>
      </details>
    </article>
  )
}

export function Discovery({
  data,
  act,
  busy,
  heading,
  children,
  onSources,
  onEvidence,
}: {
  data: Snapshot
  act: Act
  busy: boolean
  heading?: string
  children?: ReactNode
  onSources?: () => void
  onEvidence?: () => void
}) {
  const discovery = data.workspace.discovery
  const latestRun = data.diagnostics?.discoveryRuns?.[0]
  const [url, setUrl] = useState(() => suggestedWebsite(data))
  const [error, setError] = useState('')
  const [working, setWorking] = useState('')
  const [view, setView] = useState<View>('overview')
  const [product, setProduct] = useState('all')
  const [kind, setKind] = useState('all')
  const [changeProduct, setChangeProduct] = useState('all')
  const results = useRef<HTMLDivElement>(null)
  const [reveal, setReveal] = useState(0)
  useLayoutEffect(() => {
    if (!reveal) return
    results.current?.focus({ preventScroll: true })
    results.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [reveal])
  const chooseView = (next: View) => {
    setView(next)
    setReveal((value) => value + 1)
  }
  const id = useId()
  const canEdit = data.user.role === 'owner'
  useEffect(() => {
    setUrl(suggestedWebsite(data))
    setError('')
  }, [data.workspace.id, discovery?.url])
  useEffect(() => {
    setView('overview')
    setProduct('all')
    setKind('all')
    setChangeProduct('all')
  }, [data.workspace.id])
  const run = async (action: string, params?: Record<string, unknown>) => {
    setError('')
    setWorking(action)
    try {
      await act(action, params)
      if (action === 'discover') {
        setView('overview')
        setProduct('all')
        setKind('all')
        setChangeProduct('all')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not complete the website research. Please retry.')
    } finally {
      setWorking('')
    }
  }
  const scan = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void run('discover', { url: url.trim() })
  }
  const scanning = working === 'discover' || working === 'discoveryRefresh'
  const observations =
    discovery?.observations.filter(
      (o) => (product === 'all' || o.product === product) && (kind === 'all' || o.kind === kind),
    ) ?? []
  const changes =
    discovery?.changes.filter((c) => changeProduct === 'all' || c.product === changeProduct) ?? []
  const showWarning = discovery && !scanning && (discovery.error || discovery.status !== 'ready')
  const form = (
    <form onSubmit={scan} className={styles.searchForm}>
      <label htmlFor={id + '-url'}>Your website</label>
      <div className={styles.searchRow}>
        <div className={styles.urlField}>
          <Globe2 size={17} aria-hidden />
          <input
            id={id + '-url'}
            name="website"
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoComplete="url"
            spellCheck={false}
            required
            maxLength={2048}
            placeholder="your-product.com"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            disabled={busy}
            aria-describedby={id + '-hint'}
          />
        </div>
        <button className="btn primary" disabled={busy || !url.trim()}>
          {scanning ? (
            <LoaderCircle size={16} className="spin" aria-hidden />
          ) : (
            <Search size={16} aria-hidden />
          )}
          {scanning ? 'Researching…' : discovery ? 'Find competitors again' : 'Research competitors'}
        </button>
      </div>
      <small id={id + '-hint'}>
        Research uses public websites and web search. Customer feedback and ads have separate source coverage.
      </small>
    </form>
  )
  const baseline = (
    <div className={styles.baseline}>
      <div className={styles.baselineArt} aria-hidden>
        <Radio size={26} />
        <span />
        <span />
      </div>
      <h4>{discovery?.lastDiscovered ? 'Your baseline is ready' : 'Your first check starts here'}</h4>
      <p>No changes recorded yet. Later website checks compare pages with the saved baseline.</p>
      <div className={styles.baselineNext}>
        <Clock3 size={13} aria-hidden />
        {discovery?.monitoring
          ? discovery.nextCheck
            ? 'Next check · ' + checked(discovery.nextCheck)
            : 'Next check is not scheduled'
          : 'Monitoring is paused'}
      </div>
    </div>
  )
  return (
    <section className={styles.discovery} aria-labelledby={id + '-heading'}>
      {!discovery ? (
        <div className={styles.welcome}>
          <span className={styles.welcomeIcon} aria-hidden>
            <Radio size={26} />
          </span>
          <div className={styles.eyebrow}>Competitor intelligence</div>
          <h2 id={id + '-heading'}>{heading ?? 'See who’s building in your space'}</h2>
          <p>Start with your website. Get a competitor landscape you can keep watching.</p>
          {canEdit ? form : <p>Ask a workspace owner to start website research.</p>}
          {!scanning && (
            <div className={styles.startSteps} role="group" aria-label="What website research includes">
              <span>
                <Globe2 size={17} aria-hidden />
                <b>Understand your product</b>
              </span>
              <span>
                <Users2 size={17} aria-hidden />
                <b>Find relevant competitors</b>
              </span>
              <span>
                <Radio size={17} aria-hidden />
                <b>Watch website changes</b>
              </span>
            </div>
          )}
          <ErrorText message={error} />
          {scanning && (
            <ResearchProgress url={url} mode={working === 'discoveryRefresh' ? 'monitoring' : 'research'} />
          )}
          {children && <div className={styles.manual}>{children}</div>}
        </div>
      ) : (
        <>
          <div className={styles.hero}>
            <div className={styles.heroTop}>
              <div className={styles.productIdentity}>
                <span className={styles.productMark} aria-hidden>
                  {initials(discovery.profile.name)}
                </span>
                <div>
                  <div className={styles.eyebrow}>Your competitive landscape</div>
                  <h2 id={id + '-heading'}>{heading ?? discovery.profile.name}</h2>
                  <SourceLink url={discovery.profile.url}>{domain(discovery.profile.url)}</SourceLink>
                </div>
              </div>
              <div className={styles.monitorActions}>
                <span className={styles.status} data-state={discovery.monitoring ? 'active' : 'paused'}>
                  <span className={styles.dot} aria-hidden />
                  {discovery.monitoring ? 'Monitoring enabled' : 'Monitoring paused'}
                </span>
                {canEdit && (
                  <div className={styles.controls}>
                    <button
                      type="button"
                      className="btn primary"
                      disabled={busy || (discovery.status === 'failed' && !discovery.lastDiscovered)}
                      onClick={() => void run('discoveryRefresh')}
                    >
                      <RefreshCw
                        size={14}
                        className={working === 'discoveryRefresh' ? 'spin' : ''}
                        aria-hidden
                      />{' '}
                      Check for changes
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={busy || (discovery.status === 'failed' && !discovery.lastDiscovered)}
                      onClick={() => void run('discoveryMonitor', { enabled: !discovery.monitoring })}
                    >
                      {discovery.monitoring ? (
                        <Pause size={14} aria-hidden />
                      ) : (
                        <Play size={14} aria-hidden />
                      )}
                      {discovery.monitoring ? 'Pause monitoring' : 'Resume monitoring'}
                    </button>
                  </div>
                )}
              </div>
            </div>
            <div className={styles.heroBottom}>
              <div className={styles.timestamps}>
                <span>
                  <strong>Last checked</strong> {checked(discovery.lastChecked)}
                </span>
                <span>
                  <strong>Next check</strong>{' '}
                  {discovery.monitoring
                    ? discovery.nextCheck
                      ? checked(discovery.nextCheck)
                      : 'Not scheduled'
                    : 'Paused'}
                </span>
              </div>
              <div className={styles.heroDetails}>
                <details className={styles.about}>
                  <summary>
                    About this product <ChevronDown size={12} aria-hidden />
                  </summary>
                  <div className={styles.aboutContent}>
                    <span className={styles.detailLabel}>{discovery.profile.category}</span>
                    <p>{discovery.profile.summary}</p>
                    {discovery.profile.audience && (
                      <p>
                        <strong>Audience:</strong> {discovery.profile.audience}
                      </p>
                    )}
                    {discovery.targetSource === 'indexed' && (
                      <p>
                        Identified from indexed official sources. The direct page did not provide enough
                        usable product information.
                      </p>
                    )}
                    <div className={styles.citations}>
                      {discovery.profile.citations?.map((citation) => (
                        <SourceLink key={citation.url} url={citation.url}>
                          {citation.title || 'Official source'}
                        </SourceLink>
                      ))}
                    </div>
                  </div>
                </details>
                {canEdit && (
                  <details
                    className={styles.researchSettings}
                    open={discovery.status === 'failed' && !discovery.lastDiscovered ? true : undefined}
                  >
                    <summary>
                      <Settings2 size={13} aria-hidden /> Research settings{' '}
                      <ChevronDown size={12} aria-hidden />
                    </summary>
                    <div className={styles.settingsContent}>
                      {form}
                      <p>
                        Find new competitors with a fresh search. Scheduled checks revisit the saved websites.
                      </p>
                    </div>
                  </details>
                )}
              </div>
            </div>
          </div>
          <ErrorText message={error} />
          {scanning && (
            <ResearchProgress
              url={working === 'discoveryRefresh' ? discovery.url : url}
              mode={working === 'discoveryRefresh' ? 'monitoring' : 'research'}
            />
          )}
          {working === 'discoveryMonitor' && (
            <p className={styles.pending} role="status">
              <LoaderCircle size={15} className="spin" aria-hidden /> Updating monitoring settings…
            </p>
          )}

          <div className={styles.metrics}>
            {[
              {
                count: discovery.competitors.length,
                label: 'Competitors',
                detail: 'Research suggestions',
                view: 'competitors' as View,
                icon: Users2,
              },
              {
                count: discovery.changes.length,
                label: 'Website changes',
                detail: discovery.changes.length
                  ? 'Recorded since your baseline'
                  : 'Waiting for the next change',
                view: 'updates' as View,
                icon: Radio,
              },
              {
                count: discovery.observations.length,
                label: 'Product insights',
                detail: 'Dated vendor observations',
                view: 'insights' as View,
                icon: Layers3,
              },
            ].map((metric) => (
              <button
                type="button"
                key={metric.view}
                className={styles.metric}
                onClick={() => chooseView(metric.view)}
              >
                <span className={styles.metricIcon}>
                  <metric.icon size={17} aria-hidden />
                </span>
                <span className={styles.metricValue}>{metric.count}</span>
                <span className={styles.metricLabel}>{metric.label}</span>
                <span className={styles.metricDetail}>{metric.detail}</span>
                <ArrowUpRight size={15} className={styles.metricArrow} aria-hidden />
              </button>
            ))}
          </div>

          <div className={styles.coverageStrip} role="group" aria-label="Source coverage summary">
            <span className={styles.coverageLabel}>
              <ShieldCheck size={13} aria-hidden /> Coverage
            </span>
            {discovery.coverage.map((source) => (
              <button
                type="button"
                key={source.id}
                onClick={() => chooseView('coverage')}
                className={styles.coveragePill}
                data-state={source.status}
              >
                <span className={styles.dot} aria-hidden />{' '}
                {source.id === 'websites'
                  ? 'Websites'
                  : source.id === 'search'
                    ? 'Web search'
                    : source.id === 'reddit'
                      ? 'Reddit'
                      : 'Meta ads'}{' '}
                <span>{coverageLabels[source.status]}</span>
              </button>
            ))}
          </div>
          {showWarning && discovery.status === 'failed' && (
            <div className={styles.warning} role="status">
              <span className={styles.warningDot} aria-hidden />
              <strong>
                {discovery.status === 'failed'
                  ? discovery.lastDiscovered
                    ? 'Website checks could not complete'
                    : 'Research needs another try'
                  : 'Research has limited coverage'}
              </strong>
              <button type="button" onClick={() => chooseView('coverage')}>
                View details <ArrowRight size={13} aria-hidden />
              </button>
            </div>
          )}

          <div className={styles.navigation} role="group" aria-label="Landscape views">
            {views.map((item) => (
              <button
                type="button"
                key={item.id}
                aria-pressed={view === item.id}
                onClick={() => chooseView(item.id)}
              >
                {item.label}
                {item.id === 'updates' && discovery.changes.length > 0 && (
                  <span>{discovery.changes.length}</span>
                )}
              </button>
            ))}
          </div>
          <div className={styles.viewContent} ref={results} tabIndex={-1} aria-label="Landscape results">
            {view === 'overview' && (
              <>
                <div className={styles.overviewGrid}>
                  <section className={styles.overviewSection} aria-labelledby={id + '-competitors'}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h3 id={id + '-competitors'}>
                          Your competitors <span>{discovery.competitors.length}</span>
                        </h3>
                        <p>Suggested matches for your product.</p>
                      </div>
                      <button type="button" onClick={() => chooseView('competitors')}>
                        View all <ArrowRight size={13} aria-hidden />
                      </button>
                    </div>
                    <div className={styles.previewCompetitors}>
                      {discovery.competitors.slice(0, 3).map((competitor) => (
                        <CompetitorCard key={competitor.url} competitor={competitor} compact />
                      ))}
                    </div>
                    {!discovery.competitors.length && (
                      <div className={styles.empty}>
                        <Users2 size={22} aria-hidden />
                        <h4>No competitors found yet</h4>
                        <p>Open Research settings to try again when unavailable sources recover.</p>
                      </div>
                    )}
                  </section>
                  <section className={styles.updatesPreview} aria-labelledby={id + '-updates'}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h3 id={id + '-updates'}>Latest updates</h3>
                        <p>Changes to monitored websites.</p>
                      </div>
                      {discovery.changes.length > 0 && (
                        <button type="button" onClick={() => chooseView('updates')}>
                          View all <ArrowRight size={13} aria-hidden />
                        </button>
                      )}
                    </div>
                    {discovery.changes.length ? (
                      <div className={styles.changeFeed}>
                        {discovery.changes.slice(0, 2).map((change) => (
                          <ChangeCard key={change.id} change={change} compact />
                        ))}
                      </div>
                    ) : (
                      baseline
                    )}
                  </section>
                </div>
                {discovery.observations.length > 0 && (
                  <section className={styles.insightsPreview} aria-labelledby={id + '-insights'}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h3 id={id + '-insights'}>Worth a closer look</h3>
                        <p>Features, pricing and positioning captured from vendor pages.</p>
                      </div>
                      <button type="button" onClick={() => chooseView('insights')}>
                        All insights <ArrowRight size={13} aria-hidden />
                      </button>
                    </div>
                    <div className={styles.insightsGrid}>
                      {discovery.observations.slice(0, 3).map((observation) => (
                        <InsightCard key={observation.id} observation={observation} />
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}

            {view === 'competitors' && (
              <section aria-labelledby={id + '-all-competitors'}>
                <div className={styles.sectionHeading}>
                  <div>
                    <h3 id={id + '-all-competitors'}>
                      Discovered competitors <span>{discovery.competitors.length}</span>
                    </h3>
                    <p>AI research suggestions. Open the sources to verify relevance and market fit.</p>
                  </div>
                </div>
                {discovery.competitors.length ? (
                  <div className={styles.competitors}>
                    {discovery.competitors.map((competitor) => (
                      <CompetitorCard key={competitor.url} competitor={competitor} />
                    ))}
                  </div>
                ) : (
                  <div className={styles.empty}>
                    <Users2 size={24} aria-hidden />
                    <h4>No competitors were verified in this scan</h4>
                    <p>Try researching again when the unavailable sources recover.</p>
                  </div>
                )}
              </section>
            )}

            {view === 'updates' && (
              <section aria-labelledby={id + '-all-updates'}>
                <div className={styles.sectionHeading}>
                  <div>
                    <h3 id={id + '-all-updates'}>
                      What changed <span>{discovery.changes.length}</span>
                    </h3>
                    <p>Differences from earlier website checks. Failed reads do not count as changes.</p>
                  </div>
                  {discovery.changes.length > 0 && (
                    <label className={styles.filter}>
                      <span>Product</span>
                      <select
                        aria-label="Filter updates by product"
                        value={changeProduct}
                        onChange={(e) => setChangeProduct(e.target.value)}
                      >
                        <option value="all">All products</option>
                        {[...new Set(discovery.changes.map((c) => c.product))].map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                {changes.length ? (
                  <div className={styles.changeFeed}>
                    {changes.map((change) => (
                      <ChangeCard key={change.id} change={change} />
                    ))}
                  </div>
                ) : discovery.changes.length ? (
                  <div className={styles.empty}>
                    <h4>No updates match this product</h4>
                    <button type="button" className="btn" onClick={() => setChangeProduct('all')}>
                      Show all updates
                    </button>
                  </div>
                ) : (
                  baseline
                )}
              </section>
            )}

            {view === 'insights' && (
              <section aria-labelledby={id + '-all-insights'}>
                <div className={styles.sectionHeading}>
                  <div>
                    <h3 id={id + '-all-insights'}>
                      Product &amp; pricing observations <span>{discovery.observations.length}</span>
                    </h3>
                    <p>
                      Vendor claims from the last competitor search. Original observation dates stay attached.
                    </p>
                  </div>
                </div>
                <div className={styles.filters}>
                  <label className={styles.filter}>
                    <span>Product</span>
                    <select
                      aria-label="Filter insights by product"
                      value={product}
                      onChange={(e) => setProduct(e.target.value)}
                    >
                      <option value="all">All products</option>
                      {[...new Set(discovery.observations.map((o) => o.product))].map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={styles.filter}>
                    <span>Type</span>
                    <select
                      aria-label="Filter insights by type"
                      value={kind}
                      onChange={(e) => setKind(e.target.value)}
                    >
                      <option value="all">All types</option>
                      {Object.entries(kindLabels).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <span className={styles.filterCount}>
                    {observations.length} {observations.length === 1 ? 'observation' : 'observations'}
                  </span>
                </div>
                {observations.length ? (
                  <div className={styles.insightsGrid}>
                    {observations.map((observation) => (
                      <InsightCard key={observation.id} observation={observation} />
                    ))}
                  </div>
                ) : (
                  <div className={styles.empty}>
                    <Layers3 size={24} aria-hidden />
                    <h4>
                      {discovery.observations.length
                        ? 'No insights match these filters'
                        : 'No product insights available yet'}
                    </h4>
                    <p>
                      {discovery.observations.length
                        ? 'Try another product or observation type.'
                        : 'The pages checked did not provide usable product or pricing observations.'}
                    </p>
                    {discovery.observations.length > 0 && (
                      <button
                        type="button"
                        className="btn"
                        onClick={() => {
                          setProduct('all')
                          setKind('all')
                        }}
                      >
                        Clear filters
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}

            {view === 'coverage' && (
              <section aria-labelledby={id + '-coverage'}>
                <div className={styles.sectionHeading}>
                  <div>
                    <h3 id={id + '-coverage'}>Source coverage</h3>
                    <p>What is being checked, and where the gaps are.</p>
                  </div>
                  {onSources && (
                    <button type="button" className="btn" onClick={onSources}>
                      Manage sources <ArrowRight size={13} aria-hidden />
                    </button>
                  )}
                </div>
                {showWarning && (
                  <div className={styles.coverageWarning}>
                    <strong>
                      {discovery.status === 'failed'
                        ? 'Latest check needs attention'
                        : 'Some research is unavailable'}
                    </strong>
                    <p>
                      {discovery.error ||
                        'The results cover sources that responded. Unavailable sources contribute no new observations.'}
                    </p>
                    {canEdit && latestRun && (
                      <details>
                        <summary>Research diagnostics</summary>
                        <p>
                          {latestRun.failureStage ? 'Stage: ' + latestRun.failureStage + '. ' : ''}
                          {latestRun.failureCode ? 'Reason: ' + latestRun.failureCode + '. ' : ''}Trace:{' '}
                          <code>{latestRun.traceId}</code>.{' '}
                          {latestRun.exportState === 'flushed'
                            ? 'Submitted to Mastra; receipt can be checked with this ID.'
                            : latestRun.exportState === 'failed'
                              ? 'Mastra export failed. Diagnostics are saved in this workspace.'
                              : 'Diagnostics are saved in this workspace; cloud export is not configured.'}
                        </p>
                      </details>
                    )}
                  </div>
                )}
                <div className={styles.coverage}>
                  {discovery.coverage.map((source) => (
                    <article className={styles.source} key={source.id}>
                      <div className={styles.sourceHeading}>
                        <span className={styles.sourceIcon} aria-hidden>
                          {source.id === 'websites' ? (
                            <Globe2 size={19} />
                          ) : source.id === 'search' ? (
                            <Search size={19} />
                          ) : source.id === 'reddit' ? (
                            <Users2 size={19} />
                          ) : (
                            <Layers3 size={19} />
                          )}
                        </span>
                        <h4>{source.label}</h4>
                        <span className={styles.status} data-state={source.status}>
                          {coverageLabels[source.status]}
                        </span>
                      </div>
                      <p>{source.detail}</p>
                      {!!source.links?.length && (
                        <div className={styles.sourceLinks}>
                          {(source.id === 'reddit' || source.id === 'meta') && (
                            <span className={styles.detailLabel}>
                              Open public searches · results are not imported
                            </span>
                          )}
                          <div className={styles.citations}>
                            {source.links.map((link) => (
                              <SourceLink key={link.url} url={link.url}>
                                {link.label}
                              </SourceLink>
                            ))}
                          </div>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </section>
            )}
          </div>
          <div className={styles.footer}>
            <span>
              <Clock3 size={13} aria-hidden />
              {data.user.local
                ? 'Automatic checks run while this local server is running.'
                : 'When enabled, website checks run daily; timing depends on source availability.'}
            </span>
            {onEvidence && (
              <button type="button" onClick={onEvidence}>
                Explore customer evidence <ArrowRight size={13} aria-hidden />
              </button>
            )}
          </div>
          {children && <div className={styles.manual}>{children}</div>}
        </>
      )}
    </section>
  )
}
