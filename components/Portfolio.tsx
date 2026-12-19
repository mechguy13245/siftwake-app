import { AlertTriangle, ChevronRight, Clock3 } from 'lucide-react'
import type { Snapshot } from '../lib/types'
import { Badge, Chip, ErrorText, formatCount, formatDate, Modal } from './ui'
import './portfolio.css'

type Props = {
  data: Snapshot
  close: () => void
  busy: boolean
  error: string
  select: (id: string) => void
}

export function Portfolio({ data, close, busy, error, select }: Props) {
  if (data.user.role !== 'owner') return null
  const projects = data.workspaces.filter((w) => !w.demo)
  const samples = data.workspaces.filter((w) => w.demo)
  const reports = projects.flatMap((w) => (w.overview ? [w.overview] : []))
  const reviews = reports.reduce((n, s) => n + s.followUps, 0)
  const issues = reports.reduce((n, s) => n + s.issues, 0)
  function list(items: Snapshot['workspaces']) {
    return (
      <div className="portfolio-list">
        {items.map(({ id, name, demo, overview: o }) => {
          const discovery = id === data.workspace.id ? data.workspace.discovery : undefined
          const state = !o
            ? 'Unavailable'
            : o.needsRefresh
              ? 'Refresh needed'
              : o.approved
                ? 'Approved'
                : o.evidence
                  ? 'Draft'
                  : discovery
                    ? discovery.status === 'failed' && !discovery.lastDiscovered
                      ? 'Research needs retry'
                      : discovery.monitoring
                        ? 'Monitoring enabled'
                        : 'Research saved'
                    : 'No feedback yet'
          return (
            <button
              key={id}
              aria-describedby={'portfolio-' + id}
              className="portfolio-row"
              data-demo={demo}
              disabled={busy}
              onClick={() => select(id)}
              aria-label={'Open ' + (demo ? 'sample' : 'private') + ' workspace, ' + name}
            >
              <Badge name={name} />
              <span id={'portfolio-' + id} className="portfolio-detail">
                <span className="row">
                  <b>{name}</b>
                  {id === data.workspace.id && <small>Current</small>}
                  <Chip
                    label={state}
                    tone={state === 'Approved' ? 'positive' : o?.needsRefresh ? 'mixed' : 'neutral'}
                  />
                </span>
                {o && (
                  <>
                    {o.top && !o.needsRefresh && <span>{o.top}</span>}
                    {(o.country || o.evidence > 0) && (
                      <small>
                        {[o.country, o.evidence > 0 ? 'Decision due ' + formatDate(o.due) : '']
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    )}
                    {discovery && (
                      <small className="portfolio-research">
                        {formatCount(discovery.competitors.length, 'competitor suggestion')} ·{' '}
                        {formatCount(discovery.observations.length, 'website observation')}
                      </small>
                    )}
                    {o.evidence > 0 ? (
                      <small>
                        {formatCount(o.evidence, 'feedback record')} · {formatCount(o.findings, 'finding')} ·{' '}
                        {o.planned} planned
                      </small>
                    ) : (
                      !discovery && <small>Open to view website research or add customer feedback.</small>
                    )}
                    {!!(o.followUps || o.issues) && (
                      <span className="row portfolio-flags">
                        {!!o.followUps && (
                          <span>
                            <Clock3 size={13} />
                            {formatCount(o.followUps, 'follow-up')} due
                          </span>
                        )}
                        {!!o.issues && (
                          <span>
                            <AlertTriangle size={13} />
                            {formatCount(o.issues, 'source issue')}
                          </span>
                        )}
                      </span>
                    )}
                  </>
                )}
              </span>
              <ChevronRight size={16} />
            </button>
          )
        })}
      </div>
    )
  }
  return (
    <Modal title="Studio portfolio" wide close={close} busy={busy}>
      <div className="stack">
        <ErrorText message={error} />
        <div className="portfolio-summary" aria-label="Portfolio summary">
          <div>
            <strong>{projects.length}</strong>
            <span>Private workspaces</span>
          </div>
          <div>
            <strong>{reviews}</strong>
            <span>Follow-ups due</span>
          </div>
          <div>
            <strong>{issues}</strong>
            <span>Source issues</span>
          </div>
        </div>
        <section className="portfolio-group">
          <h3>Private workspaces</h3>
          <p>
            {!projects.length
              ? 'No private workspaces yet.'
              : reports.length !== projects.length
                ? 'Some workspace summaries are unavailable.'
                : formatCount(reviews, 'follow-up') + ' due · ' + formatCount(issues, 'source issue')}
          </p>
          {projects.length > 0 && list(projects)}
        </section>
        {samples.length > 0 && (
          <section className="portfolio-group">
            <h3>Sample workspaces</h3>
            <p>Fictional records. These are excluded from private workspace totals.</p>
            {list(samples)}
          </section>
        )}
      </div>
    </Modal>
  )
}
