import { useState, type ReactNode } from 'react'
import { ArrowRight, ChevronDown, Globe2, Layers3, RefreshCw, Search, Users2 } from 'lucide-react'
import type { DiscoveryDiagnostics } from '../../lib/mastra/discovery'
import type { Discovery, DiscoveryCoverage, SiteChange, SiteObservation } from '../../lib/discovery/types'
import { Badge, formatCount, formatDate } from '../ui'
import {
  SourceLink,
  checked,
  coverageLabels,
  domain,
  humanDates,
  kindLabels,
  runExportLabels,
  runFailureLabels,
  runOperationLabels,
  runStageLabels,
  sameProduct,
} from '../research'
import { Baseline, ChangeCard, CompetitorCard, EmptyState, InsightCard } from './cards'
import styles from './views.module.css'

type Run = DiscoveryDiagnostics

const outcomeLabels: Record<Run['status'], string> = {
  success: 'Completed',
  partial: 'Partial',
  failed: 'Failed',
}
const sourceIcons: Record<DiscoveryCoverage['id'], typeof Globe2> = {
  websites: Globe2,
  search: Search,
  reddit: Users2,
  meta: Layers3,
}

const time = (value: string) => Date.parse(value) || 0
const newest = <T,>(items: T[], at: (item: T) => string) =>
  [...items].sort((a, b) => time(at(b)) - time(at(a)))

function duration(ms: number) {
  const seconds = Math.max(0, ms) / 1000
  if (seconds < 10) return seconds.toFixed(1) + ' s'
  const whole = Math.round(seconds)
  if (whole < 60) return whole + ' s'
  return Math.floor(whole / 60) + ' min' + (whole % 60 ? ' ' + (whole % 60) + ' s' : '')
}
/** The viewer's local calendar day, so changes group the way their local times read. */
function dayOf(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
}
/** Newest vendor claims, competitors before your own product, one product per round. */
function recentClaims(observations: SiteObservation[], ownName: string, limit: number) {
  const groups = new Map<string, SiteObservation[]>()
  for (const item of newest(observations, (observation) => observation.observedAt)) {
    const key = item.product.trim().toLowerCase()
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  const ordered = [...groups.values()].sort(
    (a, b) => Number(sameProduct(a[0].product, ownName)) - Number(sameProduct(b[0].product, ownName)),
  )
  const picked: SiteObservation[] = []
  for (let round = 0; picked.length < limit && ordered.some((group) => group.length > round); round++)
    for (const group of ordered) if (group[round] && picked.length < limit) picked.push(group[round])
  return picked
}

function Count({ value }: { value: number }) {
  return <span className={styles.count}>{value}</span>
}
function ViewHeader({
  id,
  title,
  count,
  description,
  children,
}: {
  id: string
  title: string
  count?: number
  description: string
  children?: ReactNode
}) {
  return (
    <div className={styles.viewHeader}>
      <div className={styles.viewTitle}>
        <h3 id={id}>
          {title}
          {count !== undefined && (
            <>
              {' '}
              <Count value={count} />
            </>
          )}
        </h3>
        <p>{description}</p>
      </div>
      {children}
    </div>
  )
}
function Panel({
  id,
  title,
  count,
  action,
  children,
}: {
  id: string
  title: string
  count?: number
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className={styles.panel} aria-labelledby={id}>
      <div className={styles.panelHeader}>
        <h3 id={id}>
          {title}
          {count !== undefined && (
            <>
              {' '}
              <Count value={count} />
            </>
          )}
        </h3>
        {action}
      </div>
      {children}
    </section>
  )
}
function MoreButton({ label, onClick, children }: { label?: string; onClick: () => void; children: string }) {
  return (
    <button type="button" className={styles.more} onClick={onClick} aria-label={label}>
      {children} <ArrowRight size={13} aria-hidden />
    </button>
  )
}

export function SummaryView({
  discovery,
  id,
  onCompetitors,
  onUpdates,
  onInsights,
}: {
  discovery: Discovery
  id: string
  onCompetitors: () => void
  onUpdates: () => void
  onInsights: () => void
}) {
  const changes = newest(discovery.changes, (change) => change.detectedAt)
  const claims = recentClaims(discovery.observations, discovery.profile.name, 2)
  return (
    <div className={styles.summary}>
      <Panel
        id={id + '-competitors'}
        title="Competitors"
        count={discovery.competitors.length}
        action={
          discovery.competitors.length > 0 && (
            <MoreButton label="View all competitors" onClick={onCompetitors}>
              View all
            </MoreButton>
          )
        }
      >
        {discovery.competitors.length ? (
          <div className={styles.rows}>
            {discovery.competitors.slice(0, 3).map((competitor) => (
              <CompetitorCard key={competitor.url} competitor={competitor} compact />
            ))}
          </div>
        ) : (
          <EmptyState icon={<Users2 size={18} />} title="No competitors found yet">
            <p>Open Research settings to search again when unavailable sources recover.</p>
          </EmptyState>
        )}
      </Panel>
      <div className={styles.side}>
        <Panel
          id={id + '-updates'}
          title="Latest updates"
          action={
            changes.length ? (
              <MoreButton label="View all updates" onClick={onUpdates}>
                View all
              </MoreButton>
            ) : (
              <MoreButton onClick={onUpdates}>Check history</MoreButton>
            )
          }
        >
          {changes.length ? (
            <div className={styles.rows} data-preview>
              {changes.slice(0, 3).map((change) => (
                <ChangeCard key={change.id} change={change} />
              ))}
            </div>
          ) : (
            <div className={styles.padded}>
              <Baseline discovery={discovery} />
            </div>
          )}
        </Panel>
        {claims.length > 0 && (
          <Panel
            id={id + '-insights'}
            title="Recent vendor claims"
            action={
              <MoreButton label="View all insights" onClick={onInsights}>
                View all
              </MoreButton>
            }
          >
            <div className={styles.rows} data-preview>
              {claims.map((observation) => (
                <InsightCard key={observation.id} observation={observation} compact />
              ))}
            </div>
          </Panel>
        )}
      </div>
    </div>
  )
}

/** In-place list for hosts without a Competitors page. */
export function CompetitorsView({ discovery, id }: { discovery: Discovery; id: string }) {
  return (
    <section aria-labelledby={id + '-all-competitors'}>
      <ViewHeader
        id={id + '-all-competitors'}
        title="Competitors"
        count={discovery.competitors.length}
        description="AI research suggestions. Open the sources to check relevance and market fit."
      />
      {discovery.competitors.length ? (
        <div className={styles.cards}>
          {discovery.competitors.map((competitor) => (
            <CompetitorCard key={competitor.url} competitor={competitor} />
          ))}
        </div>
      ) : (
        <div className={styles.box}>
          <EmptyState icon={<Users2 size={18} />} title="No competitors were verified in this search">
            <p>Try researching again when the unavailable sources recover.</p>
          </EmptyState>
        </div>
      )}
    </section>
  )
}

export function UpdatesView({ discovery, runs, id }: { discovery: Discovery; runs?: Run[]; id: string }) {
  const [product, setProduct] = useState('all')
  const products = [...new Set(discovery.changes.map((change) => change.product))]
  const changes = newest(
    discovery.changes.filter((change) => product === 'all' || change.product === product),
    (change) => change.detectedAt,
  )
  const days: { day: string; items: SiteChange[] }[] = []
  for (const change of changes) {
    const day = dayOf(change.detectedAt)
    const last = days.at(-1)
    if (last?.day === day) last.items.push(change)
    else days.push({ day, items: [change] })
  }
  return (
    <div className={styles.stack}>
      <section aria-labelledby={id + '-all-updates'}>
        <ViewHeader
          id={id + '-all-updates'}
          title="What changed"
          count={discovery.changes.length}
          description="Differences from the saved baseline. Failed or unread pages never count as changes."
        >
          {products.length > 0 && (
            <label className={styles.filter}>
              <span>Product</span>
              <select
                aria-label="Filter updates by product"
                value={product}
                onChange={(event) => setProduct(event.target.value)}
              >
                <option value="all">All products</option>
                {products.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </ViewHeader>
        {changes.length ? (
          <ol className={styles.timeline}>
            {days.map(({ day, items }) => (
              <li key={day || 'undated'} className={styles.day}>
                <div className={styles.dayLabel}>
                  <span className={styles.dayDot} aria-hidden />
                  <time dateTime={day || undefined}>{day ? formatDate(day) : 'Undated'}</time>{' '}
                  <span>{formatCount(items.length, 'change')}</span>
                </div>
                <ul className={styles.dayItems}>
                  {items.map((change) => (
                    <li key={change.id}>
                      <ChangeCard change={change} expanded />
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        ) : discovery.changes.length ? (
          <div className={styles.box}>
            <EmptyState title="No updates match this product">
              <button type="button" className="btn" onClick={() => setProduct('all')}>
                Show all updates
              </button>
            </EmptyState>
          </div>
        ) : (
          <div className={styles.box + ' ' + styles.padded}>
            <Baseline discovery={discovery} />
          </div>
        )}
      </section>
      <CheckHistory discovery={discovery} runs={runs} id={id + '-history'} />
    </div>
  )
}

function CheckHistory({ discovery, runs = [], id }: { discovery: Discovery; runs?: Run[]; id: string }) {
  const history = newest(
    runs.filter((run) => !run.synthetic),
    (run) => run.startedAt,
  )
  return (
    <section aria-labelledby={id}>
      <ViewHeader
        id={id}
        title="Check history"
        description={
          history.length
            ? 'Competitor searches and website checks from the last 30 days.'
            : 'The most recent research in this workspace.'
        }
      />
      {history.length ? (
        <ol className={styles.history}>
          {history.map((run) => {
            const Icon = run.operation === 'discovery' ? Search : RefreshCw
            const counted =
              run.status === 'failed'
                ? 'Not counted as changes'
                : run.status === 'partial'
                  ? run.operation === 'monitoring'
                    ? 'Unread pages not counted as changes'
                    : 'Some sources were unavailable'
                  : ''
            return (
              <li key={run.traceId} className={styles.run}>
                <span className={styles.runIcon} aria-hidden>
                  <Icon size={14} />
                </span>
                <div className={styles.runMain}>
                  <strong>{runOperationLabels[run.operation]}</strong>{' '}
                  <time dateTime={run.startedAt}>{formatDate(run.startedAt, true, true)}</time>
                </div>
                <span className={styles.runDuration}>
                  <span className={styles.srOnly}>Duration </span>
                  {duration(run.durationMs)}
                </span>
                <span className={styles.outcome} data-status={run.status}>
                  {outcomeLabels[run.status]}
                </span>
                {counted && (
                  <p className={styles.runNote}>
                    {counted}
                    {run.failureStage && <> · {runStageLabels[run.failureStage]}</>}
                    {run.failureCode && <> · {runFailureLabels[run.failureCode]}</>}
                  </p>
                )}
              </li>
            )
          })}
        </ol>
      ) : (
        <dl className={styles.box + ' ' + styles.facts}>
          <div>
            <dt>Latest website check</dt>
            <dd>{checked(discovery.lastChecked)}</dd>
          </div>
          {discovery.lastDiscovered && (
            <div>
              <dt>Latest competitor search</dt>
              <dd>{checked(discovery.lastDiscovered)}</dd>
            </div>
          )}
        </dl>
      )}
    </section>
  )
}

export function InsightsView({ discovery, id }: { discovery: Discovery; id: string }) {
  const [product, setProduct] = useState('all')
  const [kind, setKind] = useState('all')
  const all = discovery.observations
  const products = [...new Set(all.map((item) => item.product))]
  const kinds = (Object.keys(kindLabels) as SiteObservation['kind'][]).filter((key) =>
    all.some((item) => item.kind === key),
  )
  const shown = all.filter(
    (item) => (product === 'all' || item.product === product) && (kind === 'all' || item.kind === kind),
  )
  const filtered = product !== 'all' || kind !== 'all'
  const clear = () => {
    setProduct('all')
    setKind('all')
  }
  const own = discovery.profile.name
  const rank = (name: string) => {
    if (sameProduct(name, own)) return Number.MAX_SAFE_INTEGER
    const index = discovery.competitors.findIndex((competitor) => sameProduct(competitor.name, name))
    return index < 0 ? discovery.competitors.length : index
  }
  const groups = [...new Set(shown.map((item) => item.product))]
    .sort((a, b) => rank(a) - rank(b))
    .map((name) => ({ name, items: shown.filter((item) => item.product === name) }))
  return (
    <section aria-labelledby={id + '-all-insights'}>
      <ViewHeader
        id={id + '-all-insights'}
        title="Product insights"
        count={all.length}
        description="Vendor claims from public product pages, each with its observation date and source."
      />
      {all.length > 0 && (
        <div className={styles.filters}>
          <label className={styles.filter}>
            <span>Product</span>
            <select
              aria-label="Filter insights by product"
              value={product}
              onChange={(event) => setProduct(event.target.value)}
            >
              <option value="all">All products</option>
              {products.map((name) => (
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
              onChange={(event) => setKind(event.target.value)}
            >
              <option value="all">All types</option>
              {kinds.map((key) => (
                <option key={key} value={key}>
                  {kindLabels[key]}
                </option>
              ))}
            </select>
          </label>
          <p className={styles.filterCount} aria-live="polite">
            {filtered
              ? shown.length + ' of ' + formatCount(all.length, 'insight')
              : formatCount(all.length, 'insight')}
          </p>
          {filtered && shown.length > 0 && (
            <button type="button" className={styles.clear} onClick={clear}>
              Clear filters
            </button>
          )}
        </div>
      )}
      {groups.length ? (
        <div className={styles.groups}>
          {groups.map((group, index) => (
            <section key={group.name} className={styles.panel} aria-labelledby={id + '-group-' + index}>
              <div className={styles.groupHeader}>
                <Badge name={group.name} company={sameProduct(group.name, own)} />
                <h4 id={id + '-group-' + index}>{group.name}</h4>
                {sameProduct(group.name, own) && <span className={styles.tag}>Your product</span>}
                <Count value={group.items.length} />
              </div>
              <div className={styles.rows}>
                {group.items.map((observation) => (
                  <InsightCard
                    key={observation.id}
                    observation={observation}
                    showProduct={false}
                    level={5}
                    wide
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className={styles.box}>
          <EmptyState
            icon={<Layers3 size={18} />}
            title={all.length ? 'No insights match these filters' : 'No product insights yet'}
          >
            <p>
              {all.length
                ? 'Try another product or type.'
                : 'The pages checked did not provide usable product or pricing observations.'}
            </p>
            {all.length > 0 && (
              <button type="button" className="btn" onClick={clear}>
                Clear filters
              </button>
            )}
          </EmptyState>
        </div>
      )}
    </section>
  )
}

export function CoverageView({
  discovery,
  issue,
  latestRun,
  onSources,
  id,
}: {
  discovery: Discovery
  /** Failed or limited research, hidden while a new check runs. */
  issue: boolean
  /** Owner-only diagnostics for the most recent run. */
  latestRun?: Run
  onSources?: () => void
  id: string
}) {
  const { profile } = discovery
  return (
    <section aria-labelledby={id + '-coverage'}>
      <ViewHeader
        id={id + '-coverage'}
        title="Source coverage"
        description="What is checked, and where the gaps are."
      >
        {onSources && (
          <button type="button" className="btn small" onClick={onSources}>
            Manage sources <ArrowRight size={13} aria-hidden />
          </button>
        )}
      </ViewHeader>
      {issue && (
        <div className={styles.notice}>
          <strong>
            {profile.error
              ? 'Your website couldn’t be read in the last check'
              : discovery.status === 'failed'
                ? 'Latest check needs attention'
                : 'Some research is unavailable'}
          </strong>
          {profile.error && (
            <p>
              {domain(profile.url)}: {humanDates(profile.error)}
              {profile.checkedAt && ' · Checked ' + checked(profile.checkedAt)}
            </p>
          )}
          <p>
            {discovery.error
              ? humanDates(discovery.error)
              : 'The results cover sources that responded. Unavailable sources contribute no new observations.'}
          </p>
          {latestRun && (
            <details className={styles.diagnostics}>
              <summary>
                Research diagnostics <ChevronDown size={13} aria-hidden />
              </summary>
              <dl className={styles.diagnosticFacts}>
                <div>
                  <dt>Latest run</dt>
                  <dd>
                    {runOperationLabels[latestRun.operation]} · {checked(latestRun.startedAt)} ·{' '}
                    {outcomeLabels[latestRun.status]}
                  </dd>
                </div>
                {latestRun.failureStage && (
                  <div>
                    <dt>Affected step</dt>
                    <dd>{runStageLabels[latestRun.failureStage]}</dd>
                  </div>
                )}
                {latestRun.failureCode && (
                  <div>
                    <dt>Reason</dt>
                    <dd>{runFailureLabels[latestRun.failureCode]}</dd>
                  </div>
                )}
              </dl>
              <details className={styles.diagnostics}>
                <summary>
                  Technical details <ChevronDown size={13} aria-hidden />
                </summary>
                <p>
                  Trace ID <code>{latestRun.traceId}</code>
                  {latestRun.failureCode && (
                    <>
                      {' '}
                      · Code <code>{latestRun.failureCode}</code>
                    </>
                  )}
                </p>
                <p>{runExportLabels[latestRun.exportState]}</p>
              </details>
            </details>
          )}
        </div>
      )}
      <div className={styles.sources}>
        {discovery.coverage.map((source) => {
          const Icon = sourceIcons[source.id]
          return (
            <article className={styles.source} key={source.id}>
              <div className={styles.sourceHead}>
                <span className={styles.sourceIcon} aria-hidden>
                  <Icon size={16} />
                </span>
                <h4>{source.label}</h4>
                <span className={styles.state} data-state={source.status}>
                  {coverageLabels[source.status]}
                </span>
              </div>
              <p>{humanDates(source.detail)}</p>
              {!!source.links?.length && (
                <div className={styles.sourceLinks}>
                  {(source.id === 'reddit' || source.id === 'meta') && (
                    <span className={styles.linksLabel}>Open public searches · results are not imported</span>
                  )}
                  <div className={styles.links}>
                    {source.links.map((link) => (
                      <SourceLink key={link.url} url={link.url}>
                        {link.label}
                      </SourceLink>
                    ))}
                  </div>
                </div>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}
