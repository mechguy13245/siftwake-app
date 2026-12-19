import { useId, useState } from 'react'
import { ArrowRight, CircleAlert, Settings2, Users2 } from 'lucide-react'
import type { Snapshot } from '../../lib/types'
import type { Discovery } from '../../lib/discovery/types'
import { Empty } from '../ui'
import { checked, nextCheckLabel, relationshipLabels, sameProduct } from '../research'
import { productRows, type RelationshipFilter } from './model'
import { Matrix } from './Matrix'
import { Profile } from './Profile'
import { WatchlistTable } from './Watchlist'
import styles from '../Competitors.module.css'

const filters: RelationshipFilter[] = ['all', 'direct', 'adjacent']

function Summary({
  discovery,
  filter,
  setFilter,
  controls,
  manage,
}: {
  discovery: Discovery
  filter: RelationshipFilter
  setFilter: (value: RelationshipFilter) => void
  controls: string
  manage?: () => void
}) {
  const count = (value: RelationshipFilter) =>
    discovery.competitors.filter((c) => value === 'all' || c.relationship === value).length
  return (
    <section className={styles.summary} aria-label="Competitor summary">
      <div className={styles.filter} role="group" aria-label="Show competitors">
        {filters.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            aria-controls={controls}
            onClick={() => setFilter(value)}
          >
            {value === 'all' ? 'All' : relationshipLabels[value]}
            <span className={styles.count}>{count(value)}</span>
          </button>
        ))}
      </div>
      <dl className={styles.monitor}>
        <div>
          <dt>Monitoring</dt>
          <dd>
            <span className={styles.state} data-on={discovery.monitoring}>
              {discovery.monitoring ? 'Enabled' : 'Paused'}
            </span>
          </dd>
        </div>
        <div>
          <dt>Last check</dt>
          <dd>
            <time dateTime={discovery.lastChecked}>{checked(discovery.lastChecked)}</time>
          </dd>
        </div>
        <div>
          <dt>Next check</dt>
          <dd>
            {!discovery.monitoring ? (
              'Paused'
            ) : discovery.nextCheck ? (
              <time dateTime={discovery.nextCheck}>{nextCheckLabel(discovery.nextCheck)}</time>
            ) : (
              'Not scheduled'
            )}
          </dd>
        </div>
      </dl>
      {manage && (
        <button type="button" className={'btn small ' + styles.manage} onClick={manage}>
          <Settings2 size={14} aria-hidden /> Manage research
        </button>
      )}
    </section>
  )
}

/** Competitors page for workspaces with website research. */
export function Landscape({
  data,
  discovery,
  openOverview,
  openEvidence,
  openSources,
}: {
  data: Snapshot
  discovery: Discovery
  openOverview: () => void
  openEvidence: (product?: string) => void
  openSources: () => void
}) {
  const w = data.workspace
  const owner = data.user.role === 'owner'
  const [filter, setFilter] = useState<RelationshipFilter>('all')
  const [selected, select] = useState<string>()
  // Reset the view when another workspace loads into the same page.
  const [workspace, setWorkspace] = useState(w.id)
  if (workspace !== w.id) {
    setWorkspace(w.id)
    setFilter('all')
    select(undefined)
  }
  const heading = useId()
  const matrix = useId()
  const rows = productRows(w, discovery)
  const [own, ...competitors] = rows
  const visible = competitors.filter((r) => filter === 'all' || r.competitor?.relationship === filter)
  const open = rows.find((r) => r.key === selected)
  const extras = w.product.competitors.filter(
    (c) =>
      !sameProduct(c.name, discovery.profile.name) &&
      !discovery.competitors.some((d) => sameProduct(d.name, c.name)),
  )
  return (
    <div className={styles.page}>
      <Summary
        discovery={discovery}
        filter={filter}
        setFilter={setFilter}
        controls={matrix}
        manage={owner ? openOverview : undefined}
      />
      <section className={'panel ' + styles.panel} aria-labelledby={heading}>
        <div className={styles.sectionHead}>
          <div>
            <h2 id={heading}>Comparison</h2>
            <p>What each product says on its website, and what changed since your baseline.</p>
          </div>
        </div>
        {competitors.length ? (
          <Matrix
            id={matrix}
            rows={[own, ...visible]}
            emptyText={
              filter !== 'all' && !visible.length
                ? 'No ' + relationshipLabels[filter].toLowerCase() + ' competitors in this research.'
                : undefined
            }
            lastChecked={discovery.lastChecked}
            open={(row) => select(row.key)}
          />
        ) : (
          <div id={matrix}>
            <Empty
              icon={<Users2 size={24} aria-hidden />}
              title="No competitors found yet"
              body="This research did not return competitors. Try again from research settings when unavailable sources recover."
            >
              {owner && (
                <button type="button" className="btn primary" onClick={openOverview}>
                  Manage research <ArrowRight size={15} aria-hidden />
                </button>
              )}
            </Empty>
          </div>
        )}
        <div className={styles.notes}>
          {discovery.error && (
            <p className={styles.notice}>
              <CircleAlert size={14} aria-hidden />
              <span>{discovery.error}</span>
            </p>
          )}
          <p>
            Competitors are AI research suggestions from public websites and web search; each profile lists
            its sources. Reddit and Meta ads are not connected.
          </p>
          <button type="button" className="text-action" onClick={openSources}>
            Source coverage <ArrowRight size={13} aria-hidden />
          </button>
        </div>
      </section>
      {extras.length > 0 && filter === 'all' && (
        <WatchlistTable
          title="Also on your watchlist"
          description="Added for customer research. Not part of website research."
          entries={extras}
          data={data}
        />
      )}
      {open && (
        <Profile
          row={open}
          discovery={discovery}
          setUp={!w.setupRequired}
          close={() => select(undefined)}
          openEvidence={openEvidence}
        />
      )}
    </div>
  )
}
