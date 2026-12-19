import { AlertTriangle, ChevronRight, Clock3, Files, Plus, Radar } from 'lucide-react'
import type { Overview, Snapshot } from '../lib/types'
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
type Website = NonNullable<Overview['website']>

const researchChips = {
  partial: { label: 'Partial results', tone: 'mixed' },
  failed: { label: 'Research failed', tone: 'negative' },
} as const

/** Website research leads each row: it is saved research even when no customer feedback exists. */
function websiteSummary(site: Website) {
  return [
    site.competitors ? formatCount(site.competitors, 'competitor') : 'No competitors yet',
    site.monitoring ? 'Monitoring on' : 'Monitoring paused',
    'Checked ' + formatDate(site.lastChecked, false),
    site.changes ? formatCount(site.changes, 'change') + ' since baseline' : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

function feedbackSummary(o: Overview) {
  return [
    formatCount(o.evidence, 'record'),
    formatCount(o.findings, 'finding'),
    o.planned + ' planned',
    o.country,
    'Decision due ' + formatDate(o.due),
  ]
    .filter(Boolean)
    .join(' · ')
}

function feedbackChip(o: Overview) {
  if (o.needsRefresh) return { label: 'Refresh needed', tone: 'mixed' }
  return o.approved ? { label: 'Approved', tone: 'positive' } : { label: 'Draft', tone: 'neutral' }
}

export function Portfolio({ data, close, busy, error, select, create }: Props) {
  if (data.user.role !== 'owner') return null
  const projects = data.workspaces.filter((w) => !w.demo)
  const samples = data.workspaces.filter((w) => w.demo)
  const reports = projects.flatMap((w) => (w.overview ? [w.overview] : []))
  const sites = reports.flatMap((o) => (o.website ? [o.website] : []))
  const withFeedback = reports.filter((o) => o.evidence > 0).length
  const reviews = reports.reduce((n, s) => n + s.followUps, 0)
  const issues = reports.reduce((n, s) => n + s.issues, 0)
  const summary = [
    ['Private workspaces', projects.length],
    ['Websites monitored', sites.filter((s) => s.monitoring).length],
    ['Competitors', sites.reduce((n, s) => n + s.competitors, 0)],
    ['Website changes', sites.reduce((n, s) => n + s.changes, 0)],
  ] as const
  function list(items: Snapshot['workspaces']) {
    return (
      <div className="portfolio-list">
        {items.map(({ id, name, demo, overview: o }) => {
          const site = o?.website
          const feedback = !!o && (o.evidence > 0 || o.needsRefresh)
          const chips = [
            ...(!o ? [{ label: 'Unavailable', tone: 'neutral' }] : []),
            ...(site && site.status !== 'ready' ? [researchChips[site.status]] : []),
            ...(o && feedback ? [feedbackChip(o)] : []),
          ]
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
                    {chips.map((chip) => (
                      <Chip key={chip.label} label={chip.label} tone={chip.tone} />
                    ))}
                  </span>
                </div>
                <div id={'portfolio-' + id} className="portfolio-meta">
                  {site && (
                    <span className="portfolio-line">
                      <Radar size={14} />
                      {websiteSummary(site)}
                    </span>
                  )}
                  {o && feedback && (
                    <>
                      {o.top && !o.needsRefresh && <span className="portfolio-top">{o.top}</span>}
                      <span className="portfolio-line">
                        <Files size={14} />
                        {feedbackSummary(o)}
                      </span>
                    </>
                  )}
                  {o &&
                    !site &&
                    !feedback &&
                    (o.country ? (
                      <span className="portfolio-line">
                        <Files size={14} />
                        {o.country} · No customer feedback yet
                      </span>
                    ) : (
                      <small>No research yet</small>
                    ))}
                  {!!o && !!(o.followUps || o.issues) && (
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
          {summary.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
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
                    : [
                        sites.length + ' with website research',
                        withFeedback + ' with customer feedback',
                        reviews ? formatCount(reviews, 'follow-up') + ' due' : '',
                        issues ? formatCount(issues, 'source issue') : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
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
