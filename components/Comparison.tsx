'use client'
import { useState } from 'react'
import { ArrowUpRight, CalendarDays, ChevronRight } from 'lucide-react'
import type { Evidence, Observation, Snapshot, Source } from '../lib/types'
import { Chip, Modal, WebLink, TopicCredit, formatCount, formatDate, kindNames, toneLabels } from './ui'
import { organize, type Index } from './analysisView'
import { retainsWindow } from '../lib/ai/trends'
import './comparison.css'

type Mention = { row: Evidence; observation: Observation }
type View = { product: string; theme: string } | { release: string }
const tidy = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ')
const isFriction = (o: Observation) => o.sentiment === 'negative' || o.sentiment === 'mixed'
const day = 86_400_000

function EvidenceCell({
  mentions,
  sources,
  theme,
  product,
  focus,
  close,
}: {
  mentions: Mention[]
  sources: Source[]
  theme: string
  product: string
  focus: string
  close: () => void
}) {
  const [limit, setLimit] = useState(10)
  return (
    <Modal
      title={theme}
      overline={product + ' · ' + focus + ' · ' + formatCount(mentions.length, 'record')}
      close={close}
    >
      <div className="compare-records">
        {mentions.slice(0, limit).map(({ row, observation }) => (
          <article key={row.id}>
            <div className="row">
              <Chip label={toneLabels[observation.sentiment]} tone={observation.sentiment} />
              <b>{kindNames[row.kind]}</b>
              <span className="footnote">{formatDate(row.date)}</span>
            </div>
            <blockquote>{observation.excerpt}</blockquote>
            {observation.excerpt !== row.text && (
              <details>
                <summary>Full record</summary>
                <p>{row.text}</p>
              </details>
            )}
            <div className="section-row footnote">
              <span>
                {sources.find((s) => s.id === row.sourceId)?.name} {row.version && ' · v' + row.version}
              </span>
              {sources.find((s) => s.id === row.sourceId)?.provider === 'gnome' ? (
                <TopicCredit url={row.url} />
              ) : (
                <WebLink url={row.url}>
                  Open source <ArrowUpRight size={13} />
                </WebLink>
              )}
            </div>
          </article>
        ))}
        {limit < mentions.length && (
          <button className="btn small" type="button" onClick={() => setLimit((n) => n + 10)}>
            Show more records
          </button>
        )}
      </div>
    </Modal>
  )
}

// Use complete UTC days on either side of the reported release. Each review
// series has its own source, region and language. A keyword stream is not a cohort.
function Change({
  release,
  rows,
  sources,
  index,
  close,
}: {
  release: Evidence
  rows: Evidence[]
  sources: Source[]
  index: Index
  close: () => void
}) {
  const date = Date.parse(release.date.slice(0, 10))
  const start = date - 14 * day,
    end = date + 15 * day
  const label = (time: number) => formatDate(new Date(time).toISOString())
  const groups = new Map<
    string,
    { source: Source; language: string; prior: Evidence[]; after: Evidence[]; seen: Set<string> }
  >()
  let missing = 0
  const now = Date.now()
  for (const r of rows) {
    if (r.kind !== 'review' || tidy(r.product) !== tidy(release.product) || r.country !== release.country)
      continue
    const time = Date.parse(r.date)
    if (time < start || time >= end || (time >= date && time < date + day)) continue
    const source = sources.find((s) => s.id === r.sourceId)
    if (!r.country || !r.language || !source || !/^en(?:$|-)/i.test(r.language)) {
      missing++
      continue
    }
    const key = JSON.stringify([r.sourceId, r.language])
    if (!groups.has(key))
      groups.set(key, { source, language: r.language, prior: [], after: [], seen: new Set() })
    const series = groups.get(key)!
    if (series.seen.has(tidy(r.text))) continue
    series.seen.add(tidy(r.text))
    ;(time < date ? series.prior : series.after).push(r)
  }
  function restriction(source: Source, prior: Evidence[], after: Evidence[]) {
    if (!source.complete || source.provider === 'reddit' || source.provider === 'manual') {
      return 'Selected reports only. A complete review feed is required.'
    }
    if (!release.version) return 'The release version is unknown. Verify the rollout before comparing.'
    if (end > now) return 'The second window is still open.'
    if (
      source.lastError ||
      !source.lastSuccess ||
      !(Date.parse(source.lastSuccess) >= Math.max(end, now - 2 * day)) ||
      Date.parse(source.lastSuccess) > now ||
      !retainsWindow(source, start, now)
    ) {
      return 'Continuous coverage is unavailable for these dates.'
    }
    if (Math.min(prior.length, after.length) < 50) return 'Fewer than 50 reviews in one or both windows.'
    if (![...prior, ...after].every((r) => index.observations.has(r.id)))
      return 'Refresh the brief to analyze all reviews.'
    if (!after.some((r) => r.version === release.version))
      return 'No reviews confirm the reported version after this date.'
    if (prior.some((r) => r.version === release.version))
      return 'This version also appears before the change. Check the rollout date.'
    return ''
  }
  function window(title: string, list: Evidence[]) {
    const complaints = list.filter((e) => index.observations.get(e.id)?.some(isFriction))
    return (
      <div>
        <span className="eyebrow">{title}</span>
        <b>{formatCount(list.length, 'review')}</b>
        <span>{complaints.length} with friction</span>
      </div>
    )
  }
  return (
    <Modal
      title={release.product + ' · ' + formatDate(release.date)}
      overline={'Product change · ' + (release.country || 'Unknown market')}
      close={close}
    >
      <div className="stack compare-change">
        <div>
          <p>{release.text}</p>
          <div className="section-row footnote">
            <span>
              {sources.find((s) => s.id === release.sourceId)?.name}
              {release.version && ' · v' + release.version}
            </span>
            <WebLink url={release.url}>
              Open source <ArrowUpRight size={13} />
            </WebLink>
          </div>
        </div>
        <div className="compare-windows">
          <div>
            <b>Before</b>
            {label(start)} – {label(date - day)}
          </div>
          <div>
            <b>After</b>
            {label(date + day)} – {label(end - day)}
          </div>
        </div>
        {[...groups.entries()].map(([key, { source, language, prior, after }]) => {
          const reason = restriction(source, prior, after)
          return (
            <section key={key}>
              <h3>
                {source.name} · {language}
              </h3>
              {reason ? (
                <p className="footnote">{reason}</p>
              ) : (
                <>
                  <div className="compare-windows">
                    {window('Before', prior)}
                    {window('After', after)}
                  </div>
                  <p className="footnote">
                    Friction includes negative or mixed feedback. Versions and reviewer mix can vary. Timing
                    alone cannot establish what caused a difference.
                  </p>
                </>
              )}
            </section>
          )
        })}
        {!groups.size && (
          <p className="footnote">No comparable English reviews with a known market in these windows.</p>
        )}
        {missing > 0 && (
          <p className="footnote">
            {formatCount(missing, 'review')} excluded for market or language coverage.
          </p>
        )}
        <p className="footnote">
          Each window covers 14 full UTC days, excluding the day of the change. Sources and languages stay
          separate.
        </p>
      </div>
    </Modal>
  )
}

export function Comparison({ data }: { data: Snapshot }) {
  const w = data.workspace
  const [market, setMarket] = useState('')
  const [onlyFriction, filter] = useState(false)
  const [view, open] = useState<View>()
  const [more, showMore] = useState(false)
  const names = [w.product.name, ...w.product.competitors.map((c) => c.name)]
  const index = organize(w)
  const now = new Date().toISOString()
  const active = new Set(
    w.sources.filter((s) => s.enabled && s.policy.trim() && s.expires >= now.slice(0, 10)).map((s) => s.id),
  )
  const products = new Map(names.map((name) => [tidy(name), name]))
  const rows = w.evidence.filter(
    (e) => products.has(tidy(e.product)) && active.has(e.sourceId) && e.expiresAt > now && e.date <= now,
  )
  const markets = [...new Set([w.product.country, ...rows.map((r) => r.country || 'Unknown')])]
  const focus = markets.includes(market) ? market : w.product.country
  const local = rows.filter((r) => (r.country || 'Unknown') === focus)
  const changes = local.filter((r) => r.kind === 'release').sort((a, b) => b.date.localeCompare(a.date))
  const themes = new Map((w.analysis?.findings ?? []).map((f) => [f.theme, new Map<string, Mention[]>()]))
  const seen = new Set<string>()
  for (const row of local) {
    if (row.kind === 'release' || row.kind === 'event') continue
    const product = products.get(tidy(row.product))!
    for (const observation of index.observations.get(row.id) ?? []) {
      const series = themes.get(observation.theme)
      if (!series) continue
      const key = JSON.stringify([product, observation.theme, tidy(row.text), row.language])
      if (seen.has(key)) continue
      seen.add(key)
      if (!series.has(product)) series.set(product, [])
      if (!onlyFriction || isFriction(observation)) series.get(product)!.push({ row, observation })
    }
  }
  const matrix = [...themes].filter(([, series]) => series.size)
  const largest = Math.max(
    1,
    ...matrix.flatMap(([, series]) => [...series.values()].map((entries) => entries.length)),
  )
  const release = view && 'release' in view ? changes.find((r) => r.id === view.release) : undefined
  const close = () => open(undefined)
  const current = view && 'theme' in view ? themes.get(view.theme)?.get(view.product) : undefined
  return (
    <section className="panel comparison">
      <div className="section-row panel-top">
        <div>
          <h2>Feedback by product</h2>
          <p className="footnote">
            {w.demo ? 'Fictional sample' : 'Retained feedback'} ·{' '}
            {focus === 'Unknown' ? 'Unknown market' : focus + ' market'}
            {w.analysis ? ' · ' + formatDate(w.analysis.generatedAt) : ''}
          </p>
        </div>
        <div className="row">
          {markets.length > 1 && (
            <select
              className="compact"
              aria-label="Comparison market"
              value={focus}
              onChange={(e) => setMarket(e.target.value)}
            >
              {markets.map((code) => (
                <option key={code}>{code}</option>
              ))}
            </select>
          )}
          <div role="group" aria-label="Feedback to compare" className="compare-mode">
            {['All mentions', 'Friction only'].map((s, i) => (
              <button type="button" key={s} aria-pressed={onlyFriction === !!i} onClick={() => filter(!!i)}>
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>
      {matrix.length ? (
        <>
          <div
            className="compare-table"
            tabIndex={0}
            role="region"
            aria-label="Product comparison, scroll for more columns"
          >
            <table aria-label={'Theme counts in ' + focus}>
              <thead>
                <tr>
                  <th scope="col">Theme</th>
                  {names.map((name, i) => (
                    <th scope="col" key={name}>
                      {name}
                      {i === 0 && <span>Your product</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrix.map(([theme, series]) => (
                  <tr key={theme}>
                    <th scope="row">{theme}</th>
                    {names.map((product) => {
                      const n = series.get(product)?.length ?? 0
                      return (
                        <td key={product}>
                          {n ? (
                            <button
                              type="button"
                              className={'shade-' + Math.ceil((n * 4) / largest)}
                              aria-label={
                                product +
                                ', ' +
                                theme +
                                ', ' +
                                formatCount(n, onlyFriction ? 'friction report' : 'mention')
                              }
                              onClick={() => open({ product, theme })}
                            >
                              {n}
                            </button>
                          ) : (
                            <span aria-label="No matching records">–</span>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="footnote compare-note">
            Select a count to inspect the records. Each comment counts once per product and theme.{' '}
            {onlyFriction ? 'Friction includes negative and mixed feedback. ' : ''}Sample sizes vary. Dashes
            mean no matching feedback.
          </p>
        </>
      ) : (
        <p className="compare-note muted">
          {w.analysisError
            ? 'Refresh the brief to compare feedback.'
            : 'Add authorized customer feedback for this market to compare themes across the watchlist.'}
        </p>
      )}
      {changes.length > 0 && (
        <div className="compare-history">
          <h3>Product changes</h3>
          {changes.slice(0, more ? changes.length : 3).map((r) => (
            <button
              className="compare-event"
              key={r.id}
              type="button"
              onClick={() => open({ release: r.id })}
            >
              <CalendarDays size={16} />
              <span>
                <b>{r.product}</b> · {formatDate(r.date)}
                <small>{r.text}</small>
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
          {changes.length > 3 && (
            <button className="text-action" type="button" onClick={() => showMore(!more)}>
              {more ? 'Show fewer changes' : 'All ' + changes.length + ' changes'}
            </button>
          )}
        </div>
      )}
      {current?.length && view && 'theme' in view ? (
        <EvidenceCell {...view} focus={focus} mentions={current} sources={w.sources} close={close} />
      ) : null}
      {release && <Change release={release} rows={rows} sources={w.sources} index={index} close={close} />}
    </section>
  )
}
