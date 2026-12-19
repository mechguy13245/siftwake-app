import { ArrowRight, BookOpenCheck, Files, Radar, Users } from 'lucide-react'
import type { Act, Snapshot } from '../lib/types'
import { Discovery } from './Discovery'
import { Badge } from './ui'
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
  const w = data.workspace
  const findings = w.analysis?.findings.length ?? 0
  return (
    <div className={styles.overview}>
      {!w.demo ? (
        <Discovery
          data={data}
          act={act}
          busy={busy}
          onSources={openSources}
          onEvidence={openEvidence}
          onCompetitors={openCompetitors}
        />
      ) : (
        <>
          <section className={styles.sample}>
            <div>
              <span className="eyebrow">Explore a sample workspace</span>
              <h2>See how evidence becomes a decision.</h2>
              <p>
                This workspace contains fictional customer feedback. Explore its findings, sources and team
                decisions.
              </p>
            </div>
            <button className="btn primary" onClick={openReport}>
              Open decision brief <ArrowRight size={16} />
            </button>
          </section>
          <div className={styles.metrics}>
            <button onClick={openWatch}>
              <Users size={19} />
              <strong>{w.product.competitors.length}</strong>
              <span>Compared products</span>
              <ArrowRight size={15} />
            </button>
            <button onClick={openEvidence}>
              <Files size={19} />
              <strong>{w.evidence.length}</strong>
              <span>Customer records</span>
              <ArrowRight size={15} />
            </button>
            <button onClick={openReport}>
              <BookOpenCheck size={19} />
              <strong>{findings}</strong>
              <span>Research findings</span>
              <ArrowRight size={15} />
            </button>
          </div>
          <section className="panel">
            <div className={styles.sectionHeading}>
              <h2>Products in this research</h2>
              <button className="text-action" onClick={openWatch}>
                View watchlist <ArrowRight size={14} />
              </button>
            </div>
            <div className={styles.products}>
              {[w.product, ...w.product.competitors].map((p) => (
                <div key={p.name}>
                  <Badge name={p.name} />
                  <span>
                    <b>{p.name}</b>
                    <small>{w.evidence.filter((e) => e.product === p.name).length} customer records</small>
                  </span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
      {!w.demo && (
        <section className={styles.next}>
          <span className={styles.nextIcon}>
            {findings ? <BookOpenCheck size={21} /> : <Radar size={21} />}
          </span>
          <div>
            <h2>
              {findings
                ? 'Bring customer evidence into the decision'
                : w.setupRequired
                  ? 'Go deeper with customer research'
                  : 'What are your customers telling you?'}
            </h2>
            <p>
              {findings
                ? `${findings} findings from ${w.evidence.length} customer records are ready in your decision brief.`
                : w.setupRequired
                  ? 'Add a market and research question when you are ready to analyze customer feedback.'
                  : 'Add interviews, support conversations or reviews to build an evidence-backed decision.'}
            </p>
          </div>
          <button
            className="btn"
            onClick={
              findings || w.evidence.length || data.user.role === 'reviewer'
                ? openReport
                : w.setupRequired
                  ? openWatch
                  : add
            }
          >
            {findings || w.evidence.length || data.user.role === 'reviewer'
              ? 'Open decision brief'
              : w.setupRequired
                ? 'Set up customer research'
                : 'Add evidence'}
            <ArrowRight size={15} />
          </button>
        </section>
      )}
    </div>
  )
}
