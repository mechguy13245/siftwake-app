import { AlertTriangle, ChevronRight, Clock3, Plus } from 'lucide-react'
import type { Snapshot } from '../lib/types'
import { Badge, Chip, ErrorText, formatCount, formatDate, Modal } from './ui'
import './portfolio.css'

type Props = {
  data: Snapshot
  close: () => void
  busy: boolean
  error: string
  select: (id: string) => void
  create: () => void
}

export function Portfolio({ data, close, busy, error, select, create }: Props) {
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
            <div key={id} className="portfolio-row" data-demo={demo}>
              <Badge name={name} />
              <div className="portfolio-detail">
                <div className="row">
                  {/* The button covers the whole row. Its name stays the visible workspace name. */}
                  <button
                    className="portfolio-open"
                    disabled={busy}
                    onClick={() => select(id)}
                    aria-describedby={'portfolio-state-' + id + ' portfolio-' + id}
                  >
                    <span className="sr-only">
                      {'Open ' + (demo ? 'sample' : 'private') + ' workspace, '}
                    </span>
                    {name}
                  </button>
                  <span id={'portfolio-state-' + id} className="portfolio-state">
                    {id === data.workspace.id && <span className="portfolio-current">Current</span>}
                    <Chip
                      label={state}
                      tone={state === 'Approved' ? 'positive' : o?.needsRefresh ? 'mixed' : 'neutral'}
                    />
                  </span>
                </div>
                <div id={'portfolio-' + id} className="portfolio-meta">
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
                          {formatCount(o.evidence, 'feedback record')} · {formatCount(o.findings, 'finding')}{' '}
                          · {o.planned} planned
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
                </div>
              </div>
              <ChevronRight size={16} />
            </div>
          )
        })}
      </div>
    )
  }
  return (
    <Modal title="Studio portfolio" wide close={close} busy={busy}>
      <div className="stack">
        <ErrorText message={error} />
        <dl className="portfolio-summary">
          <div>
            <dt>Private workspaces</dt>
            <dd>{projects.length}</dd>
          </div>
          <div>
            <dt>Follow-ups due</dt>
            <dd>{reviews}</dd>
          </div>
          <div>
            <dt>Source issues</dt>
            <dd>{issues}</dd>
          </div>
        </dl>
        <section className="portfolio-group">
          <div className="portfolio-heading">
            <div>
              <h3>Private workspaces</h3>
              <p>
                {!projects.length
                  ? 'No private workspaces yet.'
                  : reports.length !== projects.length
                    ? 'Some workspace summaries are unavailable.'
                    : formatCount(reviews, 'follow-up') + ' due · ' + formatCount(issues, 'source issue')}
              </p>
            </div>
            <button className="btn primary small" disabled={busy} onClick={create}>
              <Plus size={15} />
              New workspace
            </button>
          </div>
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
