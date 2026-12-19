import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowUpRight, Globe2, LoaderCircle, Pause, Play, RefreshCw, Search, Radar } from 'lucide-react'
import type { Act, Snapshot } from '../lib/types'
import type { DiscoveryCoverage } from '../lib/discovery/types'
import { ErrorText, formatDate } from './ui'
import styles from './Discovery.module.css'

function suggestedWebsite(data: Snapshot) {
  if (data.workspace.discovery?.url) return data.workspace.discovery.url
  return (
    [data.workspace.product.question, data.workspace.product.name]
      .find((value) => /^(?:https?:\/\/)?[a-z\d](?:[a-z\d.-]*\.)[a-z]{2,}(?:\/\S*)?$/i.test(value.trim()))
      ?.trim() ?? ''
  )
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

function checked(value?: string) {
  return value ? formatDate(value, true, true) : 'Not yet checked'
}

const coverageLabels: Record<DiscoveryCoverage['status'], string> = {
  active: 'Active',
  partial: 'Limited coverage',
  'not-connected': 'Not connected',
  blocked: 'Blocked',
}
const kindLabels = { positioning: 'Positioning', pricing: 'Pricing', feature: 'Feature', release: 'Release' }

export function Discovery({
  data,
  act,
  busy,
  heading,
  children,
}: {
  data: Snapshot
  act: Act
  busy: boolean
  heading?: string
  children?: ReactNode
}) {
  const discovery = data.workspace.discovery
  const latestRun = data.diagnostics?.discoveryRuns?.[0]
  const [url, setUrl] = useState(() => suggestedWebsite(data))
  const [error, setError] = useState('')
  const [working, setWorking] = useState('')
  const id = useId()
  const canEdit = data.user.role === 'owner'
  useEffect(() => {
    setUrl(suggestedWebsite(data))
    setError('')
  }, [data.workspace.id, discovery?.url])
  const run = async (action: string, params?: Record<string, unknown>) => {
    setError('')
    setWorking(action)
    try {
      await act(action, params)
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
  return (
    <section className={styles.discovery} aria-labelledby={id + '-heading'}>
      <div className={styles.intro}>
        <div className={styles.eyebrow}>
          <Radar size={15} aria-hidden /> Competitor intelligence
        </div>
        <div className={styles.titleRow}>
          <div>
            <h2 id={id + '-heading'}>
              {heading ?? (discovery ? 'Your competitive landscape' : 'Start your first brief')}
            </h2>
            <p className={styles.description}>
              {discovery
                ? 'Competitors, public product updates and source coverage for your website.'
                : 'Enter your website. Siftwake researches your product, finds relevant competitors and checks their websites for changes.'}
            </p>
          </div>
          {discovery && (
            <span className={styles.status} data-state={discovery.monitoring ? 'active' : 'paused'}>
              <span aria-hidden className={styles.dot} />{' '}
              {discovery.monitoring ? 'Monitoring enabled' : 'Monitoring paused'}
            </span>
          )}
        </div>
        {canEdit ? (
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
              A domain is enough. Reddit feedback and Meta ads appear only when their sources are connected.
            </small>
          </form>
        ) : !discovery ? (
          <p className={styles.description}>Ask a workspace owner to start website research.</p>
        ) : null}
        {working && (
          <p className={styles.pending} role="status">
            <LoaderCircle size={15} className="spin" aria-hidden />
            {scanning
              ? working === 'discoveryRefresh'
                ? 'Checking monitored websites for changes. This may take a few minutes.'
                : 'Reading your website and searching for competitors. This may take a few minutes.'
              : 'Updating monitoring settings…'}
          </p>
        )}
        <ErrorText message={error} />
        {!discovery && children && <div className={styles.manual}>{children}</div>}
      </div>

      {discovery && (
        <div className={styles.results}>
          {(discovery.error || discovery.status !== 'ready') && (
            <div className={styles.warning} role="status">
              <strong>
                {discovery.status === 'failed'
                  ? discovery.lastDiscovered
                    ? 'Website checks could not complete'
                    : 'Research needs another try'
                  : 'Research has limited coverage'}
              </strong>
              <p>
                {discovery.error ||
                  'The results below cover the sources that responded. Check source coverage before using them.'}
              </p>
              {canEdit && latestRun && (
                <details>
                  <summary>Research details</summary>
                  <p>
                    {latestRun.failureStage ? 'Stage: ' + latestRun.failureStage + '. ' : ''}
                    {latestRun.failureCode ? 'Reason: ' + latestRun.failureCode + '. ' : ''}
                    Trace: <code>{latestRun.traceId}</code>.{' '}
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

          <section className={styles.profile} aria-label="Your product">
            <div className={styles.profileMark}>
              <Globe2 size={22} aria-hidden />
            </div>
            <div>
              <div className={styles.eyebrow}>Your product · {discovery.profile.category}</div>
              <h3>
                <SourceLink url={discovery.profile.url}>{discovery.profile.name}</SourceLink>
              </h3>
              <p>{discovery.profile.summary}</p>
              {discovery.profile.audience && (
                <p className={styles.audience}>
                  <strong>For:</strong> {discovery.profile.audience}
                </p>
              )}
              {discovery.targetSource === 'indexed' && (
                <p className={styles.audience}>
                  Identified from indexed official sources. The direct page did not provide enough usable
                  product information.
                </p>
              )}
              {!!discovery.profile.citations?.length && (
                <div className={styles.citations}>
                  {discovery.profile.citations.map((citation) => (
                    <SourceLink key={citation.url} url={citation.url}>
                      {citation.title || 'Official source'}
                    </SourceLink>
                  ))}
                </div>
              )}
            </div>
          </section>

          <div className={styles.monitor}>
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
            {canEdit && (
              <div className={styles.controls}>
                <button
                  type="button"
                  className="btn"
                  disabled={busy || (discovery.status === 'failed' && !discovery.lastDiscovered)}
                  onClick={() => void run('discoveryRefresh')}
                >
                  <RefreshCw size={14} aria-hidden /> Check for changes
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={busy || (discovery.status === 'failed' && !discovery.lastDiscovered)}
                  onClick={() => void run('discoveryMonitor', { enabled: !discovery.monitoring })}
                >
                  {discovery.monitoring ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden />}
                  {discovery.monitoring ? 'Pause monitoring' : 'Resume monitoring'}
                </button>
              </div>
            )}
          </div>

          <p className={styles.scheduleNote}>
            {data.user.local
              ? 'Automatic checks run while this local server is running.'
              : 'When enabled, website checks run daily; timing depends on source availability.'}{' '}
            Use “Find competitors again” to discover new competitors.
          </p>

          <section className={styles.section} aria-labelledby={id + '-competitors'}>
            <div className={styles.sectionHeading}>
              <h3 id={id + '-competitors'}>
                Discovered competitors <span>{discovery.competitors.length}</span>
              </h3>
              <p>AI research suggestions. Open the sources to verify relevance.</p>
            </div>
            {discovery.competitors.length ? (
              <div className={styles.competitors}>
                {discovery.competitors.map((competitor) => (
                  <article key={competitor.url} className={styles.competitor}>
                    <div className={styles.competitorTitle}>
                      <h4>
                        <SourceLink url={competitor.url}>{competitor.name}</SourceLink>
                      </h4>
                      <span className={styles.tag}>
                        {competitor.relationship === 'direct' ? 'Direct competitor' : 'Adjacent product'}
                      </span>
                    </div>
                    <p>{competitor.reason}</p>
                    <div className={styles.citations}>
                      {competitor.citations.map((citation, i) => (
                        <SourceLink key={citation.url + i} url={citation.url}>
                          {citation.title || 'Source ' + (i + 1)}
                        </SourceLink>
                      ))}
                    </div>
                    {competitor.domainVerification && (
                      <p className={styles.checked}>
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
                    <p className={styles.checked}>
                      {competitor.error
                        ? 'Website check: ' + competitor.error
                        : 'Website checked: ' + checked(competitor.checkedAt)}
                    </p>
                  </article>
                ))}
              </div>
            ) : (
              <p className={styles.empty}>
                No competitors were verified in this scan. Try researching again when the unavailable sources
                recover.
              </p>
            )}
          </section>

          <section className={styles.section} aria-labelledby={id + '-changes'}>
            <div className={styles.sectionHeading}>
              <h3 id={id + '-changes'}>What changed</h3>
              <p>Differences from earlier website checks.</p>
            </div>
            {discovery.changes.length ? (
              <div className={styles.feed}>
                {discovery.changes.map((change) => (
                  <article className={styles.change} key={change.id}>
                    <div className={styles.itemMeta}>
                      <strong>{change.product}</strong>
                      <time dateTime={change.detectedAt}>{checked(change.detectedAt)}</time>
                    </div>
                    <h4>{change.title}</h4>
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
                    <SourceLink url={change.url}>View changed page</SourceLink>
                  </article>
                ))}
              </div>
            ) : (
              <p className={styles.empty}>
                No changes recorded yet. The first successful check establishes a baseline; later checks
                compare the pages with it.
              </p>
            )}
          </section>

          <section className={styles.section} aria-labelledby={id + '-observations'}>
            <div className={styles.sectionHeading}>
              <h3 id={id + '-observations'}>Product &amp; pricing observations</h3>
              <p>
                Vendor claims captured during the last competitor search. Original dates remain visible; later
                website changes appear above.
              </p>
            </div>
            {discovery.observations.length ? (
              <div className={styles.feed}>
                {discovery.observations.map((observation) => (
                  <article className={styles.observation} key={observation.id}>
                    <div className={styles.itemMeta}>
                      <strong>{observation.product}</strong>
                      <span className={styles.tag}>{kindLabels[observation.kind]}</span>
                      <time dateTime={observation.observedAt}>{checked(observation.observedAt)}</time>
                    </div>
                    <h4>{observation.title}</h4>
                    <p>{observation.detail}</p>
                    <SourceLink url={observation.url}>View source</SourceLink>
                  </article>
                ))}
              </div>
            ) : (
              <p className={styles.empty}>
                No product or pricing observations are available from the pages checked.
              </p>
            )}
          </section>

          <section className={styles.section} aria-labelledby={id + '-coverage'}>
            <div className={styles.sectionHeading}>
              <h3 id={id + '-coverage'}>Source coverage</h3>
              <p>Research is limited to the coverage shown here. Unconnected sources contribute no data.</p>
            </div>
            <div className={styles.coverage}>
              {discovery.coverage.map((source) => (
                <article className={styles.source} key={source.id}>
                  <div className={styles.sourceHeading}>
                    <h4>{source.label}</h4>
                    <span className={styles.status} data-state={source.status}>
                      {coverageLabels[source.status]}
                    </span>
                  </div>
                  <p>{source.detail}</p>
                  {!!source.links?.length && (
                    <div className={styles.citations}>
                      {source.links.map((link) => (
                        <SourceLink key={link.url} url={link.url}>
                          {link.label}
                        </SourceLink>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          </section>
          {children && <div className={styles.manual}>{children}</div>}
        </div>
      )}
    </section>
  )
}
