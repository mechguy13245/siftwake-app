import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  Activity,
  ArrowRight,
  BookOpen,
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  FileSearch,
  Files,
  Flag,
  ListOrdered,
  Plus,
  Quote,
  Scale,
  Sparkles,
} from 'lucide-react'
import type { Act, Decision, Evidence, Finding, Snapshot } from '../lib/types'
import { currentDecision, decisionNames, inScope, questionGap } from '../lib/brief'
import { type Index, actionIcons, chartTones, decisionLines } from './analysisView'
import { Badge, Empty, Chip, Modal, actions, formatCount, formatDate, toneLabels, iso, kindNames } from './ui'
import { EvidenceList } from './Evidence'

type BriefProps = {
  data: Snapshot
  act: Act
  busy: boolean
  index: Index
  openFinding: (f: Finding) => void
  view: (e: Evidence) => void
  add: () => void
  openInbox: (product?: string) => void
  openWatch: (edit?: boolean) => void
  review: () => void
}
type Mood = (typeof chartTones)[number]
const toneNames = { ...toneLabels, unclassified: 'Unclassified' }
const ms = 86400000
function dateLabel(date: number) {
  return new Date(date).toLocaleString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}
// Records dated inside the last `days` UTC days, the window each chart period covers.
function within(rows: Evidence[], days: number, today = iso()) {
  const until = Date.parse(today) + ms
  return rows.filter((e) => {
    const t = Date.parse(e.date)
    return t >= until - days * ms && t < until
  })
}

function ActivityChart({
  index,
  rows,
  view,
}: {
  index: Index
  rows: Evidence[]
  view: (e: Evidence) => void
}) {
  const [interval, setIntervalDays] = useState(() => (within(rows, 28).length ? 28 : 90))
  const [focus, setFocus] = useState<number>()
  const [detail, setDetail] = useState<number>()
  const [filter, setFilter] = useState<Mood>()
  const scroller = useRef<HTMLDivElement>(null)
  const [earlier, setEarlier] = useState(false)
  // Periods keep a 24px target, so the smallest phones scroll a little. Start at the newest period.
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    el.scrollLeft = el.scrollWidth
    setEarlier(el.scrollLeft > 1)
  }, [interval])
  const today = iso()
  const { series, counts } = useMemo(() => {
    const start = Date.parse(today) + ms - interval * ms
    const items = within(rows, interval, today)
    const filtered = filter ? items.filter((e) => (index.tone(e.id) ?? 'unclassified') === filter) : items
    const width = interval === 90 ? 6 : interval / 14
    const series = Array.from({ length: interval / width }, (_, i) => {
      const a = start + i * width * ms,
        b = a + width * ms
      const entries = filtered.filter((e) => Date.parse(e.date) >= a && Date.parse(e.date) < b)
      const label = dateLabel(a) + (width === 1 ? '' : ' – ' + dateLabel(b - ms))
      return { a, b, entries, label, values: index.tally(entries) }
    })
    return { series, counts: index.tally(items) }
  }, [rows, index, interval, filter, today])
  const max = Math.max(2, ...series.map((b) => b.entries.length))
  const step = Math.ceil(max / 3),
    top = step * 3
  const active = typeof focus === 'number' ? series[focus] : undefined
  const current = typeof detail === 'number' ? series[detail] : undefined
  const tones = chartTones.filter((t) => counts[t] > 0 || filter === t)
  const total = series.reduce((n, b) => n + b.entries.length, 0)
  const visible = active?.values ?? counts
  const range = dateLabel(series[0].a) + ' – ' + dateLabel(series.at(-1)!.b - ms)
  return (
    <section className="chart" aria-label="Evidence volume over time">
      <div className="section-row chart-head">
        <div>
          <h2>Evidence volume</h2>
          <p aria-live="polite">
            All markets · {active ? active.label : range} ·{' '}
            {formatCount(active?.entries.length ?? total, 'record')}
            {!active && (
              <>
                {' '}
                · {interval === 90 ? '6' : interval === 28 ? '2' : '1'} day{interval === 14 ? '' : 's'} per
                bar
              </>
            )}
          </p>
        </div>
        <select
          className="compact"
          aria-label="Chart period"
          value={interval}
          onChange={(e) => {
            setIntervalDays(Number(e.target.value))
            setFocus(undefined)
            setFilter(undefined)
          }}
        >
          {[14, 28, 90].map((n) => (
            <option value={n} key={n}>
              {n} days
            </option>
          ))}
        </select>
      </div>
      <div className="chart-frame" data-earlier={earlier || undefined}>
        <div
          className="chart-scroll"
          ref={scroller}
          style={{ '--periods': total ? series.length : 0 } as CSSProperties}
          onScroll={(e) => setEarlier(e.currentTarget.scrollLeft > 1)}
        >
          <div className="plot" onMouseLeave={() => setFocus(undefined)}>
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className={'gridline' + (i === 0 ? ' bottom' : '')}
                style={{ bottom: (i * 100) / 3 + '%' }}
              >
                <span>{step * i}</span>
              </div>
            ))}
            {series.map(({ label, entries, values }, i) => {
              const description = tones
                .filter((t) => values[t])
                .map((t) => values[t] + ' ' + toneNames[t])
                .join(', ')
              return (
                <button
                  disabled={!entries.length}
                  key={i}
                  className={'period' + (active && i !== focus ? ' dim' : '')}
                  aria-label={label + ' · ' + description}
                  onMouseEnter={() => setFocus(i)}
                  onFocus={() => setFocus(i)}
                  onBlur={() => setFocus(undefined)}
                  onClick={() => setDetail(i)}
                >
                  {chartTones.map((t) =>
                    values[t] ? (
                      <span
                        key={t}
                        className={'bar fill-' + t}
                        style={{ height: (100 * values[t]) / top + '%' }}
                      />
                    ) : null,
                  )}
                </button>
              )
            })}
            {!total && <div className="no-period">No records for this period</div>}
          </div>
          <div className="chart-labels">
            {[0, 0.33, 0.66, 1].map((p, i) => (
              <span key={i}>
                {dateLabel(p === 1 ? series.at(-1)!.b - ms : series[Math.round((series.length - 1) * p)].a)}
              </span>
            ))}
          </div>
        </div>
        {earlier && (
          <span className="chart-earlier" aria-hidden>
            <ChevronLeft size={13} /> Earlier
          </span>
        )}
      </div>
      <div className="legend" role="group" aria-label="Sentiment">
        {tones.map((t) => (
          <button
            key={t}
            aria-label={'Filter chart by ' + toneNames[t] + ' ' + visible[t]}
            aria-pressed={filter === t}
            className={filter && filter !== t ? 'dim' : ''}
            onClick={() => setFilter(filter === t ? undefined : t)}
          >
            <i className={'fill-' + t} />
            {toneNames[t]} <b>{visible[t]}</b>
          </button>
        ))}
      </div>
      {current && (
        <Modal
          title={current.label}
          overline={formatCount(current.entries.length, 'record')}
          close={() => setDetail(undefined)}
        >
          <EvidenceList entries={current.entries} index={index} view={view} />
        </Modal>
      )}
    </section>
  )
}

const rankLabel = {
  test: 'Suggested test',
  interview: 'Questions to explore',
  watch: 'What to watch',
  hold: 'Missing evidence',
}

function ActionChip({ action, label, tone }: { action?: Decision['action']; label: string; tone: string }) {
  const Icon = action && actionIcons[action]
  return (
    <span className={'chip tone-' + tone}>
      {Icon && <Icon size={12} />}
      {label}
    </span>
  )
}

function DecisionPlan({ decision, className }: { decision: Decision; className: string }) {
  return (
    <dl className={className}>
      {decisionLines(decision).map(({ label, value }, i) => (
        <div key={i}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function Basis({
  finding,
  index,
  data,
  detailed,
}: {
  finding: Finding
  index: Index
  data: Snapshot
  detailed?: boolean
}) {
  const { product } = data.workspace
  const rows = index.getRows([...finding.evidenceIds, ...finding.counterIds])
  const market = rows.filter((e) => e.country === product.country)
  const reports = market.filter((e) => e.kind !== 'event' && e.kind !== 'release')
  const { negative, mixed, positive, neutral } = index.tally(reports, finding.theme)
  const event = market.find(
    (e) =>
      e.kind === 'event' &&
      e.product === product.name &&
      e.numerator &&
      index.observations.get(e.id)?.some((o) => o.theme === finding.theme && o.barrier),
  )
  const breakdown = new Map<string, number>()
  for (const e of reports) {
    const tone = index.tone(e.id, finding.theme)
    if (tone === 'negative' || tone === 'mixed') breakdown.set(e.product, (breakdown.get(e.product) ?? 0) + 1)
  }
  const counts = [...breakdown].map(([name, n]) => n + ' ' + name).join(', ')
  const events = rows.filter((e) => e.kind === 'event').length
  const releases = rows.filter((e) => e.kind === 'release').length
  const context = [
    formatCount(rows.length - events - releases, 'feedback item'),
    events && formatCount(events, 'observed event'),
    releases && formatCount(releases, 'release'),
  ]
    .filter(Boolean)
    .join(' + ')
  return (
    <div className="basis">
      <p className="finding-stats">
        {product.country && (
          <>
            <strong>{product.country}</strong>
            {' · '}
          </>
        )}
        <span>
          <i className="fill-negative" />
          {formatCount(negative + mixed, 'report')} of friction
        </span>
        {' · '}
        <span>
          <i className="fill-positive" />
          {positive} positive
        </span>
        {neutral > 0 && (
          <>
            {' · '}
            <span>
              <i className="fill-neutral" />
              {neutral} neutral
            </span>
          </>
        )}
      </p>
      <dl className="finding-facts">
        {counts && (
          <div>
            <dt>Friction by product</dt>
            <dd>{counts}</dd>
          </div>
        )}
        <div>
          <dt>All matches</dt>
          <dd>{context}</dd>
        </div>
        {event && (
          <div>
            <dt>Separate observation</dt>
            <dd>
              {detailed && <>“{event.text}” · </>}
              {event.numerator} of {event.denominator} in {product.name} hit this barrier
            </dd>
          </div>
        )}
      </dl>
      {!market.length && (
        <p className="finding-note">All matches are outside this market or have no country.</p>
      )}
    </div>
  )
}

export function Brief({ data, index, view, add, openInbox, openWatch, openFinding, review }: BriefProps) {
  const w = data.workspace,
    a = w.analysis,
    top = a?.findings[0]
  const reviewer = data.user.role === 'reviewer'
  const gap = questionGap(w)
  const chosen = top && currentDecision(w, top)
  const flagged = index.tally(w.evidence).review
  const reviewLink = flagged ? (
    <button className="text-action" onClick={review}>
      Review {formatCount(flagged, 'flagged record')} <ArrowRight size={14} />
    </button>
  ) : null
  const [sort, setSort] = useState('priority')
  const [method, setMethod] = useState(false)
  const list = [...(a?.findings ?? [])]
  const all = (f: Finding) => index.getRows([...f.evidenceIds, ...f.counterIds])
  if (sort === 'evidence') list.sort((l, r) => all(r).length - all(l).length)
  if (sort === 'confidence') {
    const levels = { high: 0, medium: 1, low: 2 }
    list.sort((l, r) => levels[l.confidence] - levels[r.confidence])
  }
  const products = [...new Set([w.product.name, ...w.product.competitors.map((c) => c.name)])]
  const contra = top?.counterIds.map((id) => index.rows.get(id)).find(Boolean)
  const largest = Math.max(1, ...list.map((f) => all(f).length))
  const charted = w.evidence.filter((e) => w.sources.some((s) => s.id === e.sourceId && s.enabled))
  const recent = within(charted, 90).length > 0
  const totals = products.map((p) => w.evidence.filter((e) => e.product === p).length)
  const most = Math.max(1, ...totals)
  if (!w.evidence.length)
    return (
      <section className="panel">
        <Empty
          headingLevel={2}
          title="Turn customer feedback into decisions"
          icon={<FileSearch />}
          body={
            reviewer
              ? w.setupRequired
                ? 'An owner or analyst can set up customer research.'
                : w.product.question
              : w.setupRequired
                ? 'Add a market and question, then import customer feedback.'
                : 'Import interviews, support conversations or reviews.'
          }
        >
          <ul className="research-steps">
            <li>
              <ListOrdered size={17} />
              <b>Ranked findings</b>
              <span>Topics by repeated friction</span>
            </li>
            <li>
              <Quote size={17} />
              <b>Cited quotes</b>
              <span>Each finding cites its records</span>
            </li>
            <li>
              <BookOpenCheck size={17} />
              <b>Decision log</b>
              <span>Tests, launches and follow-ups</span>
            </li>
          </ul>
          {!reviewer && (
            <button className="btn primary" onClick={add}>
              <Plus size={16} /> {w.setupRequired ? 'Set up customer research' : 'Add evidence'}
            </button>
          )}
          {!w.setupRequired && (
            <button className="text-action research-link" onClick={() => openWatch()}>
              View competitors <ArrowRight size={15} />
            </button>
          )}
        </Empty>
      </section>
    )
  if (!a)
    return (
      <section className="panel">
        <Empty
          headingLevel={2}
          icon={<Activity />}
          title="No current brief"
          body={
            w.analysisError ||
            (reviewer ? 'An owner or analyst can run the analysis.' : 'Run analysis to rank findings.')
          }
        >
          <div className="brief-ready">
            <Files size={15} /> {formatCount(w.evidence.length, 'customer record')} ready
          </div>
          <button className="btn" onClick={() => openInbox()}>
            View evidence
          </button>
        </Empty>
      </section>
    )
  const LeadIcon = chosen ? actionIcons[chosen.action] : Sparkles
  return (
    <div className="brief-stack">
      <div className={'highlights' + (recent ? '' : ' brief-solo')}>
        <article className="lead-insight">
          {gap ? (
            <div className="lead-grid">
              <div className="lead-main">
                <div className="lead-top">
                  <span className="priority">
                    <FileSearch size={14} /> More evidence needed
                  </span>
                </div>
                <h2>We can’t answer this question yet</h2>
                <p className="lead-claim">{gap}</p>
              </div>
              <div className="lead-evidence">
                <div className="basis">
                  <p className="finding-stats">
                    {w.product.country && (
                      <>
                        <strong>{w.product.country}</strong>
                        {' · '}
                      </>
                    )}
                    <span>0 matching feedback items</span>
                  </p>
                </div>
                {chosen && (
                  <div className="lead-plan">
                    <b>
                      {top?.theme} · {decisionNames[chosen.action]}
                    </b>
                    <DecisionPlan decision={chosen} className="finding-facts" />
                  </div>
                )}
              </div>
              <div className="lead-actions">
                {!reviewer && (
                  <button className="btn primary" onClick={add}>
                    <Plus size={15} /> Add evidence
                  </button>
                )}
                <button className="text-action" onClick={() => openWatch(true)}>
                  {reviewer ? 'View question and market' : 'Check question and market'}
                </button>
              </div>
            </div>
          ) : (
            <div className="lead-grid">
              <div className="lead-main">
                <div className="lead-top">
                  <span className="priority">
                    <LeadIcon size={14} />
                    {chosen
                      ? 'Team decision · ' + decisionNames[chosen.action]
                      : top
                        ? rankLabel[top.recommendation]
                        : 'Review needed'}
                  </span>
                  {top && <span className="lead-theme">{top.theme}</span>}
                </div>
                <h2>{top?.title ?? 'Gather more evidence'}</h2>
                {chosen ? (
                  <div className="lead-plan">
                    <DecisionPlan decision={chosen} className="finding-facts" />
                    {!!chosen.evidenceChanges?.length && (
                      <p className="lead-alert">
                        <Flag size={14} /> Supporting details changed; recheck this decision.
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="lead-claim">{top?.test ?? a.summary}</p>
                )}
              </div>
              {top && (
                <div className="lead-evidence">
                  <Basis finding={top} index={index} data={data} />
                  {contra ? (
                    <button className="counter-quote" onClick={() => view(contra)}>
                      <Scale size={15} />
                      <span>
                        <b>
                          Positive experience · {contra.product} · {kindNames[contra.kind]}
                        </b>
                        <q>{contra.text}</q>
                      </span>
                      <ChevronRight size={15} />
                    </button>
                  ) : (
                    <p className="no-counter">No positive experiences on this topic.</p>
                  )}
                </div>
              )}
              <div className="lead-actions">
                {top ? (
                  <>
                    <button className="btn primary" onClick={() => openFinding(top)}>
                      Review finding <ArrowRight size={15} />
                    </button>
                    <span>
                      {all(top).length} of {new Set(a.observations.map((o) => o.evidenceId)).size} records
                      match
                    </span>
                  </>
                ) : (
                  <button className="btn" onClick={() => openInbox()}>
                    View evidence
                  </button>
                )}
              </div>
            </div>
          )}
        </article>
        {recent && <ActivityChart index={index} rows={charted} view={view} />}
      </div>
      {reviewLink && (
        <div className="brief-flagged">
          <Flag size={15} />
          {reviewLink}
          <span>Excluded from recommendations until reviewed.</span>
        </div>
      )}
      {!!list.length && (
        <section className="panel findings">
          <div className="section-row panel-top">
            <div className="row">
              <h2>{gap ? 'Other topics' : 'Ranked findings'}</h2>
              <span className="count">{list.length}</span>
              <button
                className="inline-help"
                aria-label="How findings are ranked"
                onClick={() => setMethod(true)}
              >
                <CircleHelp size={15} />
              </button>
            </div>
            <select
              aria-label="Sort findings"
              className="compact"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="priority">Priority</option>
              <option value="evidence">Most evidence</option>
              <option value="confidence">Evidence strength</option>
            </select>
          </div>
          <div className="f-row f-head" aria-hidden>
            <span>#</span>
            <span>Topic</span>
            <span>Evidence</span>
            <span>Strength</span>
            <span>Next step</span>
          </div>
          {list.map((f) => {
            const rows = all(f),
              accounts = rows.filter((e) => e.kind !== 'event' && e.kind !== 'release'),
              counts = index.tally(accounts, f.theme)
            const reviewed = currentDecision(w, f)
            const relevant = inScope(w, f)
            const context = rows.length - accounts.length
            const summary = [
              ...chartTones.filter((t) => counts[t]).map((t) => counts[t] + ' ' + toneNames[t].toLowerCase()),
              ...(context ? [formatCount(context, 'event or release', 'events or releases')] : []),
            ].join(', ')
            const alert = f.trends.some((t) => t.alert)
            const rank = String(a.findings.indexOf(f) + 1).padStart(2, '0')
            const note = reviewed
              ? 'Team decision · ' + decisionNames[reviewed.action]
              : relevant
                ? f.title
                : 'Outside this question or market'
            const step = reviewed
              ? decisionNames[reviewed.action]
              : relevant
                ? actions[f.recommendation]
                : 'Context'
            return (
              <button
                key={f.id}
                className="f-row f-line"
                data-context={relevant ? undefined : true}
                onClick={() => openFinding(f)}
              >
                <span className="rank">{rank}</span>
                <span className="f-topic">
                  <b>{f.theme}</b>
                  {reviewed && <span className="logged">Logged</span>}
                  {alert && <span className="alert-label">Trend</span>}
                  <small>{note}</small>
                </span>
                <span className="f-evidence" title={summary}>
                  <span className="f-track">
                    {chartTones.map((t) =>
                      counts[t] > 0 ? (
                        <i
                          key={t}
                          className={'fill-' + t}
                          style={{ width: (100 * counts[t]) / largest + '%' }}
                        />
                      ) : null,
                    )}
                    {context > 0 && (
                      <i className="fill-unclassified" style={{ width: (100 * context) / largest + '%' }} />
                    )}
                  </span>
                  <span>
                    {rows.length}
                    <span className="f-unit"> {rows.length === 1 ? 'record' : 'records'}</span>
                    {summary && <span className="f-summary"> ({summary})</span>}
                  </span>
                </span>
                <span className="certainty">
                  <span className={'confidence level-' + f.confidence} aria-hidden>
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>{f.confidence}</span>
                </span>
                <ActionChip
                  action={reviewed?.action ?? (relevant ? f.recommendation : undefined)}
                  label={step}
                  tone={reviewed || !relevant ? 'neutral' : f.recommendation}
                />
                <span className="end-arrow">
                  <ChevronRight size={16} />
                </span>
              </button>
            )
          })}
        </section>
      )}
      <section className="panel coverage">
        <div className="section-row panel-top">
          <h2>Product coverage</h2>
          <button className="text-action" onClick={() => openWatch()}>
            Competitors <ArrowRight size={14} />
          </button>
        </div>
        <div className="coverage-grid">
          {products.map((p, i) => (
            <button
              key={p}
              style={{ '--share': (100 * totals[i]) / most + '%' } as CSSProperties}
              onClick={() => openInbox(p)}
            >
              <Badge name={p} company={i === 0} />
              <span>
                <b>{p}</b>
                <small>{formatCount(totals[i], 'record')}</small>
              </span>
            </button>
          ))}
        </div>
      </section>
      <div className="brief-footer">
        <span>Analyzed locally · {formatDate(a.generatedAt, true, true)}</span>
        <button className="text-action" onClick={() => setMethod(true)}>
          Review method <CircleHelp size={14} />
        </button>
      </div>
      {method && (
        <Modal title="How to read this brief" overline={w.product.name} close={() => setMethod(false)}>
          <div className="stack brief-method">
            <p>{a.summary}</p>
            {reviewLink}
            <dl className="pairs">
              <div>
                <dt>Question</dt>
                <dd>{w.product.question}</dd>
              </div>
              <div>
                <dt>Alternatives</dt>
                <dd>{w.product.options || 'No alternatives recorded'}</dd>
              </div>
              <div>
                <dt>Market</dt>
                <dd>
                  {w.product.country}
                  {w.product.due && ' · Decision due ' + formatDate(w.product.due)}
                </dd>
              </div>
              <div>
                <dt>Model</dt>
                <dd>{a.model}</dd>
              </div>
              <div>
                <dt>Analysis time</dt>
                <dd>{formatDate(a.generatedAt, true, true)}</dd>
              </div>
            </dl>
            <section>
              <h3>How topics are matched</h3>
              <p>
                We match the question to topics or words in feedback from the selected market. For a broad
                question we also check the alternatives. Review the matches, as the wording can miss related
                feedback. We prioritize repeated problems with your app, then problems across products. A
                suggested test needs at least two reports of friction with your app and one with another
                product in {w.product.country}, with more reports of friction than positive and neutral
                reports combined. A neutral label can mean the tone was unclear.
              </p>
            </section>
            <section>
              <h3>Evidence strength</h3>
              <p>
                High strength means a proposed test also has a matching event with at least two observed
                occurrences of the barrier. Medium means a known topic has at least two local friction reports
                and the same majority. All other findings have low strength. These labels describe support for
                investigating a problem. They cannot predict lift. Check the original wording. The model can
                miss implied criticism or attach it to the wrong topic.
              </p>
            </section>
            <section>
              <h3>How records are counted</h3>
              <p>
                Each bar counts distinct records for that theme across markets. Negative and mixed reports
                count as friction. Events and releases are separate from reports. One record can have
                different sentiments on two themes. The activity chart counts the whole record once by UTC
                date.
              </p>
            </section>
          </div>
        </Modal>
      )}
    </div>
  )
}

export function FindingDialog({
  data,
  index,
  view,
  finding: f,
  decide,
  close,
}: {
  data: Snapshot
  index: Index
  view: (e: Evidence) => void
  finding: Finding
  decide: () => void
  close: () => void
}) {
  const [tab, setTab] = useState<'support' | 'counter' | 'trend'>('support')
  const support = index.getRows(f.evidenceIds),
    counter = index.getRows(f.counterIds)
  const list = tab === 'counter' ? counter : support
  const chosen = currentDecision(data.workspace, f)
  const relevant = inScope(data.workspace, f)
  const title = chosen
    ? 'Team decision · ' + decisionNames[chosen.action]
    : relevant
      ? f.title
      : 'Outside this question or market'
  return (
    <Modal
      title={title}
      overline={f.theme + ' · ' + f.confidence + ' evidence strength'}
      close={close}
      wide
      tabs={
        <div className="segmented">
          <button aria-pressed={tab === 'support'} onClick={() => setTab('support')}>
            Evidence ({support.length})
          </button>
          <button aria-pressed={tab === 'counter'} onClick={() => setTab('counter')}>
            Positive experiences ({counter.length})
          </button>
          <button aria-pressed={tab === 'trend'} onClick={() => setTab('trend')}>
            Trends
          </button>
        </div>
      }
    >
      <div className="stack">
        <p className="finding-summary">{f.summary}</p>
        <Basis finding={f} index={index} data={data} detailed />
        {chosen && (
          <div className="decision-context">
            <DecisionPlan decision={chosen} className="pairs" />
          </div>
        )}
        {!relevant && chosen && <p className="finding-note">Outside the current question or market.</p>}
        {relevant && !chosen && (
          <details className="extra">
            <summary>Suggested approach and measures</summary>
            <dl className="pairs">
              <div>
                <dt>Possible explanation</dt>
                <dd>{f.hypothesis}</dd>
              </div>
              <div>
                <dt>{rankLabel[f.recommendation]}</dt>
                <dd>{f.test}</dd>
              </div>
              <div>
                <dt>Success metric</dt>
                <dd>{f.metric}</dd>
              </div>
              <div>
                <dt>Also check</dt>
                <dd>{f.guardrail}</dd>
              </div>
            </dl>
          </details>
        )}
        {data.user.role !== 'analyst' && (
          <div className="finding-actions">
            <button className="btn primary" onClick={decide}>
              <BookOpen size={15} /> Log decision
            </button>
          </div>
        )}
        {tab !== 'trend' ? (
          list.length ? (
            <EvidenceList key={tab} entries={list} index={index} view={view} theme={f.theme} />
          ) : (
            <p className="muted">
              No {tab === 'counter' ? 'positive experiences' : 'supporting records'} found.
            </p>
          )
        ) : (
          <div className="stack">
            <p className="muted">
              Compares the last two complete 14-day windows per product, country, language and source. An
              alert flags a change, not its cause.
            </p>
            {f.trends.length ? (
              f.trends.map((t, i) => (
                <div key={i} className="finding-trend">
                  <div className="section-row">
                    <b>
                      {t.product} · {t.country} · {t.language}
                    </b>
                    <Chip
                      label={
                        t.alert
                          ? 'Alert'
                          : Math.min(t.totalPrior, t.totalRecent) < 50
                            ? 'Too few reviews'
                            : t.reason.startsWith('No increase')
                              ? 'No alert'
                              : 'Limited coverage'
                      }
                      tone={t.alert ? 'negative' : 'neutral'}
                    />
                  </div>
                  <p>
                    {data.workspace.sources.find((s) => s.id === t.sourceId)?.name} · Recent {t.recent}/
                    {t.totalRecent} · Prior {t.prior}/{t.totalPrior}
                  </p>
                  <p>{t.reason}</p>
                </div>
              ))
            ) : (
              <p>No comparable review windows are available.</p>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
