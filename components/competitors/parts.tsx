import { Check, CircleAlert, Clock3 } from 'lucide-react'
import type { SiteChange, SiteObservation } from '../../lib/discovery/types'
import { checked, domain, excerpt, relationshipLabels } from '../research'
import { formatCount } from '../ui'
import { checkLabels, checkState, claimExcerpt, shortDate, type ProductRow } from './model'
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

/** A host that wraps after its subdomain ("about." / "doordash.com") instead of clipping. */
export function Host({ url }: { url: string }) {
  const host = domain(url)
  const split = host.lastIndexOf('.', host.lastIndexOf('.') - 1) + 1
  return (
    <span className={styles.domain}>
      {host.slice(0, split)}
      {split > 0 && <wbr />}
      {host.slice(split)}
    </span>
  )
}

/**
 * The newest claim of one kind: its title and a short excerpt of what the vendor
 * says, with the total when `count` names the items. The surrounding column or
 * group heading names them as vendor claims; the profile has every full claim.
 */
export function Claims({ items, count }: { items: SiteObservation[]; count?: string }) {
  if (!items.length) return <NotObserved />
  const [latest] = items
  return (
    <div className={styles.claim}>
      <b>{excerpt(latest.title, 60)}</b>
      <p>{claimExcerpt(latest.detail)}</p>
      <span className={styles.meta}>
        <time dateTime={latest.observedAt}>{shortDate(latest.observedAt)}</time>
        {count
          ? ' · ' + formatCount(items.length, count)
          : items.length > 1
            ? ' · +' + (items.length - 1) + ' more'
            : ''}
      </span>
    </div>
  )
}

export function LatestChange({ changes }: { changes: SiteChange[] }) {
  if (!changes.length) return <span className={styles.none}>No changes since baseline</span>
  const [latest] = changes
  return (
    <div className={styles.claim}>
      <b>{excerpt(latest.title, 60)}</b>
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
