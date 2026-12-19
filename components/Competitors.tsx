'use client'
import type { Act, Snapshot } from '../lib/types'
import { Badge, formatCount } from './ui'
import { SourceLink, domain, relationshipLabels, sameProduct } from './research'

/**
 * Competitors page (#watchlist). Placeholder baseline; the full comparison and
 * profile experience replaces it. Customer-research focus and the customer
 * evidence comparison render below this component (Control, tab "watchlist").
 */
export function Competitors({
  data,
  openOverview,
}: {
  data: Snapshot
  act: Act
  busy: boolean
  openOverview: () => void
  /** Opens Customer evidence, filtered to one product when given. */
  openEvidence: (product?: string) => void
  openSources: () => void
}) {
  const w = data.workspace
  const discovery = w.discovery
  if (discovery)
    return (
      <section className="panel">
        <h2>Competitors · {discovery.competitors.length}</h2>
        <ul>
          {discovery.competitors.map((c) => (
            <li key={c.url}>
              <SourceLink url={c.url}>{c.name}</SourceLink> · {relationshipLabels[c.relationship]} ·{' '}
              {domain(c.url)} · {c.reason}
            </li>
          ))}
        </ul>
      </section>
    )
  if (!w.product.competitors.length)
    return (
      <section className="panel">
        <h2>No competitors yet</h2>
        <button className="btn primary" onClick={openOverview}>
          Start with your website
        </button>
      </section>
    )
  return (
    <section className="panel">
      <h2>Competitors · {w.product.competitors.length}</h2>
      {w.product.competitors.map((c) => (
        <div key={c.name} className="row">
          <Badge name={c.name} />
          <b>{c.name}</b> {c.job} ·{' '}
          {formatCount(w.evidence.filter((e) => sameProduct(e.product, c.name)).length, 'record')}
        </div>
      ))}
    </section>
  )
}
