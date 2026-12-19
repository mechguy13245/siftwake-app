import { useMemo, useState } from 'react'
import {
  ArrowRight,
  ChevronRight,
  CircleHelp,
  FileSearch,
  BookOpen,
  Activity,
  Scale,
  Sparkles,
  Plus,
} from 'lucide-react'
import type { Act, Evidence, Finding, Snapshot } from '../lib/types'
import { currentDecision, decisionNames, decisionSummary, inScope, questionGap } from '../lib/brief'
import { type Index, chartTones } from './analysisView'
import { Badge, Empty, Chip, Modal, actions, formatCount, formatDate, toneLabels, iso, kindNames } from './ui'
import { EvidenceList } from './Evidence'
import { Discovery } from './Discovery'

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

function ActivityChart({
  index,
  rows,
  view,
}: {
  index: Index
  rows: Evidence[]
  view: (e: Evidence) => void
}) {
  const [interval, setIntervalDays] = useState(28)
  const [focus, setFocus] = useState<number>()
  const [detail, setDetail] = useState<number>()
  const [filter, setFilter] = useState<Mood>()
  const today = iso()
  const { series, counts } = useMemo(() => {
    const until = Date.parse(today) + ms,
      start = until - interval * ms
    const items = rows.filter((e) => {
      const t = Date.parse(e.date)
      return t >= start && t < until
    })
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
  return (
    <section className="chart" aria-label="Evidence volume over time">
      <div className="section-row chart-head">
        <div>
          <h2>Evidence volume</h2>
          <p aria-live="polite">
            All markets · {active ? active.label + ' · ' : ''}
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
      <div className="legend">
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
  if (detailed) {
    return (
      <p className="basis">
        {counts && (
          <>
            {product.country} friction · {counts}
            <br />
          </>
        )}
        All matches · {context}.{' '}
        {finding.counterIds.length > 0 && 'Positive experiences are in a separate tab.'}
        {event && (
          <>
            {' '}
            <br />
            Separate observation in {product.name} · “{event.text}” ({event.numerator} of {event.denominator})
          </>
        )}
      </p>
    )
  }
  return (
    <p className="basis">
      <strong>{product.country}</strong> · {formatCount(negative + mixed, 'report')} of friction · {positive}{' '}
      positive
      {neutral > 0 && ' · ' + neutral + ' neutral'}
      {counts && (
        <>
          <br />
          Friction by product · {counts}
        </>
      )}
      <br />
      All matches · {context}
      {event && (
        <>
          <br />
          Separate observation · {event.numerator} of {event.denominator} in {product.name} hit this barrier
        </>
      )}
      {!market.length && ' · All matches are outside this market or have no country.'}
    </p>
  )
}

export function Brief({
  data,
  act,
  busy,
  index,
  view,
  add,
  openInbox,
  openWatch,
  openFinding,
  review,
}: BriefProps) {
  const w = data.workspace,
    a = w.analysis,
    top = a?.findings[0]
  const gap = questionGap(w)
  const chosen = top && currentDecision(w, top)
  const flagged = index.tally(w.evidence).review
  const reviewLink = flagged ? (
    <button className="text-action" onClick={review}>
      Review {formatCount(flagged, 'flagged record')} <ArrowRight size={14} />
    </button>
  ) : null
  const [sort, setSort] = useState('priority')
  const list = [...(a?.findings ?? [])]
  const all = (f: Finding) => index.getRows([...f.evidenceIds, ...f.counterIds])
  if (sort === 'evidence') list.sort((l, r) => all(r).length - all(l).length)
  if (sort === 'confidence') {
    const levels = { high: 0, medium: 1, low: 2 }
    list.sort((l, r) => levels[l.confidence] - levels[r.confidence])
  }
  const [method, setMethod] = useState(false)
  const products = [...new Set([w.product.name, ...w.product.competitors.map((c) => c.name)])]
  const contra = top?.counterIds.map((id) => index.rows.get(id)).find(Boolean)
  const largest = Math.max(1, ...list.map((f) => all(f).length))
  const discovery =
    !w.demo && (!w.evidence.length || w.discovery) ? (
      <Discovery data={data} act={act} busy={busy}>
        {!w.evidence.length && (
          <>
            <span>Have your own research?</span>
            {data.user.role !== 'reviewer' && !w.setupRequired && (
              <button className="btn" onClick={add}>
                <Plus size={15} /> Add evidence
              </button>
            )}
            <button className="text-action" onClick={() => openWatch()}>
              View watchlist <ArrowRight size={15} />
            </button>
          </>
        )}
      </Discovery>
    ) : null
  if (!w.evidence.length && discovery) return discovery
  if (!w.evidence.length)
    return (
      <section className="panel">
        <Empty
          title="Start your first brief"
          icon={<FileSearch />}
          body={
            data.user.role === 'reviewer'
              ? w.product.question
              : 'Start with a firsthand note about ' +
                w.product.name +
                '. For a comparison, add competitors to the watchlist and check permissions in Sources before importing a CSV.'
          }
        >
          {data.user.role !== 'reviewer' && (
            <button className="btn primary" onClick={add}>
              <Plus size={16} /> Add evidence
            </button>
          )}
          <button className="text-action" onClick={() => openWatch()}>
            View watchlist <ArrowRight size={15} />
          </button>
        </Empty>
      </section>
    )
  if (!a)
    return (
      <div className="brief-stack">
        {discovery}
        <section className="panel">
          <Empty
            icon={<Activity />}
            title="No current brief"
            body={w.analysisError || 'Run analysis to group the evidence and prepare a decision.'}
          >
            <button className="btn" onClick={() => openInbox()}>
              View evidence
            </button>
          </Empty>
        </section>
      </div>
    )
  return (
    <div className="brief-stack">
      {discovery}
      <div className="highlights">
        <article className="lead-insight">
          {gap ? (
            <>
              <div className="row priority">
                <FileSearch size={15} /> More evidence needed
              </div>
              <h2>We can’t answer this question yet</h2>
              <p className="basis">0 matching feedback items · {w.product.country}</p>
              <p>{gap}</p>
              {chosen && (
                <div className="team-plan">
                  <p>
                    <strong>
                      {top?.theme} · {decisionNames[chosen.action]}
                    </strong>
                  </p>
                  {decisionSummary(chosen).map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>
              )}
              <div className="lead-actions gap-actions">
                {data.user.role !== 'reviewer' && (
                  <button className="btn primary" onClick={add}>
                    Add evidence
                  </button>
                )}
                <button className="text-action" onClick={() => openWatch(true)}>
                  {data.user.role === 'reviewer' ? 'View watchlist' : 'Check question and market'}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="row priority">
                <Sparkles size={15} />
                {chosen ? 'Team decision' : top ? rankLabel[top.recommendation] : 'Review needed'}
                {top && <span> / </span>}
                {top?.theme}
              </div>
              <h2>{chosen ? decisionNames[chosen.action] : (top?.title ?? 'Gather more evidence')}</h2>
              {top && <Basis finding={top} index={index} data={data} />}
              {chosen ? (
                <div className="team-plan">
                  {decisionSummary(chosen).map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                  {!!chosen.evidenceChanges?.length && (
                    <p>Supporting details changed. Recheck this decision.</p>
                  )}
                </div>
              ) : (
                <p>{top?.test ?? a.summary}</p>
              )}
              {top && contra ? (
                <button className="counter-quote" onClick={() => view(contra)}>
                  <Scale size={15} aria-hidden />
                  <span>
                    <b>
                      Positive experience · {contra.product} · {kindNames[contra.kind]}
                    </b>{' '}
                    “{contra.text}”
                  </span>
                  <ChevronRight size={14} />
                </button>
              ) : top ? (
                <p className="no-counter">No separate positive experiences identified.</p>
              ) : null}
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
            </>
          )}
        </article>
        <ActivityChart
          index={index}
          rows={w.evidence.filter((e) => w.sources.some((s) => s.id === e.sourceId && s.enabled))}
          view={view}
        />
      </div>
      {reviewLink && (
        <div className="row">
          {reviewLink}
          <span className="muted footnote">Excluded from recommendations until reviewed.</span>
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
            <span>Theme</span>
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
            return (
              <button key={f.id} className="f-row f-line" onClick={() => openFinding(f)}>
                <span className="rank">{String(a.findings.indexOf(f) + 1).padStart(2, '0')}</span>
                <span className="f-topic">
                  <b>{f.theme}</b>
                  {reviewed && <span className="logged">Logged</span>}
                  {alert && <span className="alert-label">Trend</span>}
                  <small>
                    {reviewed
                      ? 'Team decision · ' + decisionNames[reviewed.action]
                      : relevant
                        ? f.title
                        : 'Outside this question or market'}
                  </small>
                </span>
                <span className="f-evidence" title={summary}>
                  <span className="f-track" aria-label={summary}>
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
                  </span>
                </span>
                <span className="certainty">
                  <span className={'confidence level-' + f.confidence} aria-hidden>
                    <i />
                    <i />
                    <i />
                  </span>
                  {f.confidence}
                </span>
                <Chip
                  label={
                    reviewed
                      ? decisionNames[reviewed.action]
                      : relevant
                        ? actions[f.recommendation]
                        : 'Context'
                  }
                  tone={reviewed || !relevant ? 'neutral' : f.recommendation}
                />
                <ChevronRight size={16} className="end-arrow" />
              </button>
            )
          })}
        </section>
      )}
      <section className="panel coverage">
        <div className="section-row panel-top">
          <h2>Product coverage</h2>
          <button className="text-action" onClick={() => openWatch()}>
            Watchlist <ArrowRight size={14} />
          </button>
        </div>
        <div className="coverage-grid">
          {products.map((p, i) => {
            const n = w.evidence.filter((e) => e.product === p).length
            return (
              <button key={p} onClick={() => openInbox(p)}>
                <Badge name={p} company={i === 0} />
                <span>
                  <b>{p}</b>
                  <small>{formatCount(n, 'record')}</small>
                </span>
              </button>
            )
          })}
        </div>
      </section>
      <div className="brief-footer">
        <span>Analyzed locally</span>
        <button className="text-action" onClick={() => setMethod(true)}>
          Review method <CircleHelp size={14} />
        </button>
      </div>
      {method && (
        <Modal title="How to read this brief" overline={w.product.name} close={() => setMethod(false)}>
          <div className="stack">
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
            <p>
              We match the question to topics or words in feedback from the selected market. For a broad
              question we also check the alternatives. Review the matches, as the wording can miss related
              feedback. We prioritize repeated problems with your app, then problems across products. A
              suggested test needs at least two reports of friction with your app and one with another product
              in {w.product.country}, with more reports of friction than positive and neutral reports
              combined. A neutral label can mean the tone was unclear.
            </p>
            <p>
              High strength means a proposed test also has a matching event with at least two observed
              occurrences of the barrier. Medium means a known topic has at least two local friction reports
              and the same majority. All other findings have low strength. These labels describe support for
              investigating a problem. They cannot predict lift. Check the original wording. The model can
              miss implied criticism or attach it to the wrong topic.
            </p>
            <p>
              Each bar counts distinct records for that theme across markets. Negative and mixed reports count
              as friction. Events and releases are separate from reports. One record can have different
              sentiments on two themes. The activity chart counts the whole record once by UTC date.
            </p>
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
        <p>{f.summary}</p>
        <Basis finding={f} index={index} data={data} detailed />
        {chosen && (
          <div className="decision-context">
            {decisionSummary(chosen).map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
        )}
        {!relevant && <p>This topic does not answer the current question in this market.</p>}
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
          <div>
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
              The last two complete 14-day windows are compared within the same product, country, language and
              source. An alert signals a change worth checking. It does not identify a cause.
            </p>
            {f.trends.length ? (
              f.trends.map((t, i) => (
                <div key={i} className="decision-context">
                  <div className="row">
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
