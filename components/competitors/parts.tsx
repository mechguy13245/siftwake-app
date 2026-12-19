import { Check, CircleAlert, Clock3 } from 'lucide-react'
import type { SiteChange, SiteObservation } from '../../lib/discovery/types'
import { checked, observationText, relationshipLabels } from '../research'
import { formatCount, formatDate } from '../ui'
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
 * The newest claim of one kind, or with `count` the two newest plus the total.
 * The surrounding column or group heading names them as vendor claims; the
 * tooltip repeats the attribution with the full text.
 */
export function Claims({ items, count }: { items: SiteObservation[]; count?: string }) {
  if (!items.length) return <NotObserved />
  const shown = items.slice(0, count ? 2 : 1)
  const rest = items.length - shown.length
  return (
    <div
      className={styles.claim}
      title={shown
        .map((o) => 'Vendor claim observed ' + formatDate(o.observedAt) + ': ' + observationText(o.detail))
        .join('\n')}
    >
      {shown.map((o) => (
        <span key={o.id} className={styles.claimTitle} data-compact={count ? true : undefined}>
          {o.title}
        </span>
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
    <div className={styles.claim} title={latest.title + ' · detected ' + checked(latest.detectedAt)}>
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
 * Website check state. Your own site is read during every monitoring run, but
 * per-page results are only stored for competitors, so it shows the run time.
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
  if (!row.competitor)
    return (
      <span className={styles.check} data-state="own">
        <span>Last check</span>
        <time className={styles.meta} dateTime={lastChecked}>
          {when(lastChecked)}
        </time>
      </span>
    )
  const { checkedAt, error } = row.competitor
  const state = checkState(row.competitor)
  const Icon = checkIcons[state]
  return (
    <span className={styles.check} data-state={state} title={error}>
      <span className={styles.checkLabel}>
        <Icon size={13} aria-hidden />
        {checkLabels[state]}
      </span>
      {checkedAt && (
        <time className={styles.meta} dateTime={checkedAt}>
          {(state === 'unavailable' ? 'Last read ' : '') + when(checkedAt)}
        </time>
      )}
    </span>
  )
}
