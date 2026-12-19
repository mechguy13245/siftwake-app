import { Check, CircleAlert, Clock3 } from 'lucide-react'
import type { SiteChange, SiteObservation } from '../../lib/discovery/types'
import { checked, excerpt, observationText, relationshipLabels } from '../research'
import { formatCount } from '../ui'
import { checkLabels, checkState, shortDate, type ProductRow } from './model'
import styles from '../Competitors.module.css'

export function RelationshipTag({ row }: { row: ProductRow }) {
  const value = row.competitor?.relationship
  return (
    <span className={styles.relationship} data-relationship={value ?? 'own'}>
      {value ? relationshipLabels[value] : 'Your product'}
    </span>
  )
}

export function NotObserved() {
  return <span className={styles.none}>Not observed</span>
}

/**
 * The newest claim of one kind, or with `count` the two newest plus the total:
 * its title and what the vendor actually says. The surrounding column or group
 * heading names them as vendor claims; the profile has the full text.
 */
export function Claims({ items, count }: { items: SiteObservation[]; count?: string }) {
  if (!items.length) return <NotObserved />
  const shown = items.slice(0, count ? 2 : 1)
  const rest = items.length - shown.length
  return (
    <div className={styles.claim}>
      {shown.map((o) => (
        <div key={o.id} className={styles.claimItem} data-compact={count ? true : undefined}>
          <b>{o.title}</b>
          <p>{excerpt(observationText(o.detail), count ? 80 : 110)}</p>
        </div>
      ))}
      <span className={styles.meta}>
        <time dateTime={items[0].observedAt}>{shortDate(items[0].observedAt)}</time>
        {count ? ' · ' + formatCount(items.length, count) : rest > 0 ? ' · +' + rest + ' more' : ''}
      </span>
    </div>
  )
}

export function LatestChange({ changes }: { changes: SiteChange[] }) {
  if (!changes.length) return <span className={styles.none}>No changes since baseline</span>
  const [latest] = changes
  return (
    <div className={styles.claim}>
      <span className={styles.claimTitle}>{latest.title}</span>
      <span className={styles.meta}>
        <time dateTime={latest.detectedAt}>{shortDate(latest.detectedAt)}</time>
        {changes.length > 1 && ' · ' + formatCount(changes.length, 'change')}
      </span>
    </div>
  )
}

const checkIcons = { checked: Check, unavailable: CircleAlert, pending: Clock3 }

/**
 * Website check state, the same for competitors and your own product. Research
 * saved before own-site results were stored only knows when the last run was.
 */
export function CheckStatus({
  row,
  lastChecked,
  detailed = false,
}: {
  row: ProductRow
  lastChecked: string
  detailed?: boolean
}) {
  const when = (value: string) => (detailed ? checked(value) : shortDate(value))
  if (!row.check)
    return (
      <span className={styles.check} data-state="run">
        <span>Last check</span>
        <time className={styles.meta} dateTime={lastChecked}>
          {when(lastChecked)}
        </time>
      </span>
    )
  const { checkedAt } = row.check
  const state = checkState(row.check)
  const Icon = checkIcons[state]
  return (
    <span className={styles.check} data-state={state}>
      <span className={styles.checkLabel}>
        <Icon size={13} aria-hidden />
        {checkLabels[state]}
      </span>
      {checkedAt && (
        <time className={styles.meta} dateTime={checkedAt}>
          {state === 'unavailable' && 'Last read '}
          <span className={styles.date}>{when(checkedAt)}</span>
        </time>
      )}
    </span>
  )
}
