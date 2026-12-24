import { useId } from 'react'
import { ArrowRight, BookOpenCheck, FlaskConical, Radar } from 'lucide-react'
import type { Act, Snapshot } from '../lib/types'
import { Discovery } from './Discovery'
import { Metrics } from './overview/Metrics'
import { sameProduct } from './research'
import { Badge, formatCount, initials } from './ui'
import styles from './Overview.module.css'

export function Overview({
  data,
  act,
  busy,
  openReport,
  openEvidence,
  openSources,
  openWatch,
  openCompetitors,
  add,
}: {
  data: Snapshot
  act: Act
  busy: boolean
  openReport: () => void
  openEvidence: () => void
  openSources: () => void
  openWatch: () => void
  /** Opens the Competitors page (#watchlist). */
  openCompetitors?: () => void
  add: () => void
}) {
  const id = useId()
  const w = data.workspace
  const findings = w.analysis?.findings.length ?? 0

  if (w.demo) {
    const showCompetitors = openCompetitors ?? openWatch
    const records = (name: string) => w.evidence.filter((item) => sameProduct(item.product, name)).length
    return (
      <div className={styles.overview}>
        <section className={styles.sample} aria-labelledby={id + '-sample'}>
          <span className={styles.mark} aria-hidden>
            {initials(w.product.name)}
          </span>
          <div className={styles.sampleText}>
            <div className={styles.sampleTitle}>
              <h2 id={id + '-sample'}>See how evidence becomes a decision.</h2>
              <span className={styles.sampleTag}>
                <FlaskConical size={12} aria-hidden /> Sample workspace
              </span>
            </div>
            <p>
              {w.product.name} holds fictional customer feedback. Explore its findings, sources and team
              decisions.
            </p>
          </div>
          <button type="button" className="btn primary" onClick={openReport}>
            Open decision brief <ArrowRight size={15} aria-hidden />
          </button>
        </section>
        <Metrics
          items={[
            {
              id: 'products',
              value: w.product.competitors.length,
              label: 'Compared products',
              detail: w.product.competitors.map((competitor) => competitor.name).join(', '),
              onSelect: showCompetitors,
            },
            {
              id: 'records',
              value: w.evidence.length,
              label: 'Customer records',
              detail: 'From ' + formatCount(w.sources.length, 'source'),
              onSelect: openEvidence,
            },
            {
              id: 'findings',
              value: findings,
              label: 'Research findings',
              detail: w.decisions.length
                ? formatCount(w.decisions.length, 'decision') + ' logged'
                : 'In the decision brief',
              onSelect: openReport,
            },
          ]}
        />
        <section className={styles.products} aria-labelledby={id + '-products'}>
          <div className={styles.productsHeader}>
            <h2 id={id + '-products'}>Products in this research</h2>
            <button type="button" className={styles.more} onClick={showCompetitors}>
              View competitors <ArrowRight size={13} aria-hidden />
            </button>
          </div>
          <ul className={styles.productList}>
            {[w.product, ...w.product.competitors].map((product, index) => (
              <li key={product.name}>
                <Badge name={product.name} company={index === 0} />
                <span>
                  <b>{product.name}</b>
                  <small>
                    {index === 0 && 'Your product · '}
                    {formatCount(records(product.name), 'customer record')}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    )
  }

  const briefReady = findings > 0 || w.evidence.length > 0 || data.user.role === 'reviewer'
  return (
    <div className={styles.overview}>
      <Discovery data={data} act={act} busy={busy} onSources={openSources} onCompetitors={openCompetitors} />
      <section className={styles.next} aria-labelledby={id + '-next'}>
        <span className={styles.nextIcon} aria-hidden>
          {findings ? <BookOpenCheck size={17} /> : <Radar size={17} />}
        </span>
        <div className={styles.nextText}>
          <div className={styles.nextTitle}>
            <h2 id={id + '-next'}>
              {findings
                ? 'Bring customer evidence into the decision'
                : w.setupRequired
                  ? 'Go deeper with customer research'
                  : 'What are your customers telling you?'}
            </h2>
            {!findings && <span className={styles.optional}>Optional</span>}
          </div>
          <p>
            {findings
              ? `${formatCount(findings, 'finding')} from ${formatCount(w.evidence.length, 'customer record')} are ready in your decision brief.`
              : w.setupRequired
                ? 'Add a market and research question when you are ready to analyze customer feedback.'
                : 'Add interviews, support conversations or reviews to build an evidence-backed decision.'}
          </p>
        </div>
        <button
          type="button"
          className="btn"
          data-analytics-event={w.setupRequired && !briefReady ? 'research setup clicked' : undefined}
          onClick={briefReady ? openReport : w.setupRequired ? openWatch : add}
        >
          {briefReady ? 'Open decision brief' : w.setupRequired ? 'Set up customer research' : 'Add evidence'}
          <ArrowRight size={15} aria-hidden />
        </button>
      </section>
    </div>
  )
}
