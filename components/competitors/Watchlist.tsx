import { useId } from 'react'
import { ArrowRight, Radar } from 'lucide-react'
import type { Competitor, Evidence, Snapshot } from '../../lib/types'
import { Badge, formatCount, formatDate } from '../ui'
import { SourceLink, domain, excerpt, isWebUrl } from '../research'
import { recordsFor } from './model'
import styles from '../Competitors.module.css'

function Website({ url }: { url?: string }) {
  return isWebUrl(url) ? (
    <SourceLink url={url} className={styles.domainLink}>
      {domain(url)}
    </SourceLink>
  ) : (
    <span className={styles.domain}>No website added</span>
  )
}

function Release({ release }: { release?: Evidence }) {
  if (!release) return <span className={styles.none}>None recorded</span>
  return (
    <div className={styles.claim}>
      <span className={styles.releaseText}>{excerpt(release.text, 90)}</span>
      <span className={styles.meta}>
        <time dateTime={release.date}>{formatDate(release.date)}</time>
      </span>
    </div>
  )
}

/**
 * Customer-research watchlist: task, website, record count and the latest
 * release record per product. It holds links only, so the customer-evidence
 * comparison table below stays the only one with count buttons.
 */
export function WatchlistTable({
  title,
  description,
  entries,
  data,
}: {
  title: string
  description: string
  entries: Competitor[]
  data: Snapshot
}) {
  const heading = useId()
  const caption = useId()
  const rows = entries.map((entry) => {
    const records = recordsFor(data.workspace.evidence, entry.name)
    return { entry, records, release: records.find((e) => e.kind === 'release') }
  })
  return (
    <section className={'panel ' + styles.panel} aria-labelledby={heading}>
      <div className={styles.sectionHead}>
        <div>
          <h2 id={heading}>
            {title} <span className={styles.headCount}>{entries.length}</span>
          </h2>
          <p>{description}</p>
        </div>
      </div>
      <div className={styles.scroller} role="region" aria-labelledby={caption} tabIndex={0}>
        <table className={styles.watchlist}>
          <caption id={caption} className={styles.visuallyHidden}>
            {title}: task to compare, customer records and the latest recorded change for each product
          </caption>
          <thead>
            <tr>
              <th scope="col">Product</th>
              <th scope="col">Task to compare</th>
              <th scope="col">Customer records</th>
              <th scope="col">Latest change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ entry, records, release }) => (
              <tr key={entry.name}>
                <th scope="row">
                  <div className={styles.product}>
                    <Badge name={entry.name} />
                    <div>
                      <span className={styles.name}>{entry.name}</span>
                      <Website url={entry.url} />
                    </div>
                  </div>
                </th>
                <td>{entry.job || <span className={styles.none}>Not added</span>}</td>
                <td className={styles.number}>{formatCount(records.length, 'record')}</td>
                <td>
                  <Release release={release} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className={styles.cards}>
        {rows.map(({ entry, records, release }) => (
          <li key={entry.name} className={styles.card}>
            <div className={styles.cardHead}>
              <Badge name={entry.name} />
              <div>
                <span className={styles.name}>{entry.name}</span>
                <Website url={entry.url} />
              </div>
              <span className={styles.number}>{formatCount(records.length, 'record')}</span>
            </div>
            <dl className={styles.facts}>
              <div>
                <dt>Task</dt>
                <dd>{entry.job || <span className={styles.none}>Not added</span>}</dd>
              </div>
              <div>
                <dt>Latest change</dt>
                <dd>
                  <Release release={release} />
                </dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Competitors page for customer-research workspaces without website research. */
export function Watchlist({ data, openOverview }: { data: Snapshot; openOverview: () => void }) {
  const w = data.workspace
  const heading = useId()
  return (
    <div className={styles.page}>
      <WatchlistTable
        title="Watchlist"
        description={
          w.demo
            ? 'Products compared in this sample research. All records are fictional.'
            : 'Products you compare in customer research.'
        }
        entries={w.product.competitors}
        data={data}
      />
      {!w.demo && data.user.role === 'owner' && (
        <section className={styles.invite} aria-labelledby={heading}>
          <span className={styles.inviteIcon} aria-hidden>
            <Radar size={20} />
          </span>
          <div>
            <h2 id={heading}>Find competitors from your website</h2>
            <p>Get cited competitor suggestions, then watch their websites for changes.</p>
          </div>
          <button type="button" className="btn" onClick={openOverview}>
            Start website research <ArrowRight size={15} aria-hidden />
          </button>
        </section>
      )}
    </div>
  )
}
