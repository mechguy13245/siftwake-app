import type { Evidence, Workspace } from '../../lib/types'
import type { DiscoveredCompetitor, Discovery, SiteChange, SiteObservation } from '../../lib/discovery/types'
import { formatDate } from '../ui'
import { excerpt, observationText, sameProduct } from '../research'

export type RelationshipFilter = 'all' | DiscoveredCompetitor['relationship']
type CheckState = 'checked' | 'unavailable' | 'pending'
type WebsiteCheck = { checkedAt?: string; error?: string }

/** One product in the website comparison: your product or a discovered competitor. */
export type ProductRow = {
  key: string
  name: string
  url: string
  /** Absent for your own product. */
  competitor?: DiscoveredCompetitor
  /** Latest website check. Research saved before own-site results were stored has none for your product. */
  check?: WebsiteCheck
  /** Newest first. */
  observations: SiteObservation[]
  /** Newest first. */
  changes: SiteChange[]
  /** Customer records for this product, newest first. */
  records: Evidence[]
}

const newestFirst = (a: string, b: string) => b.localeCompare(a)

export function recordsFor(evidence: Evidence[], ...names: string[]) {
  return evidence
    .filter((e) => names.some((name) => sameProduct(e.product, name)))
    .sort((a, b) => newestFirst(a.date, b.date))
}

export function productRows(w: Workspace, d: Discovery): ProductRow[] {
  const row = (name: string, url: string, competitor?: DiscoveredCompetitor): ProductRow => ({
    key: competitor ? 'competitor:' + competitor.url + ':' + competitor.name : 'own',
    name,
    url,
    competitor,
    check: competitor ?? (d.profile.checkedAt || d.profile.error ? d.profile : undefined),
    observations: d.observations
      .filter((o) => sameProduct(o.product, name))
      .sort((a, b) => newestFirst(a.observedAt, b.observedAt)),
    changes: d.changes
      .filter((c) => sameProduct(c.product, name))
      .sort((a, b) => newestFirst(a.detectedAt, b.detectedAt)),
    // Customer records for your product use the workspace product name.
    records: competitor ? recordsFor(w.evidence, name) : recordsFor(w.evidence, name, w.product.name),
  })
  // Direct competitors first; the research order is kept within each group.
  const ordered = [...d.competitors].sort(
    (a, b) => Number(a.relationship !== 'direct') - Number(b.relationship !== 'direct'),
  )
  return [row(d.profile.name, d.profile.url), ...ordered.map((c) => row(c.name, c.url, c))]
}

export const ofKind = (row: ProductRow, kind: SiteObservation['kind']) =>
  row.observations.filter((o) => o.kind === kind)

/** Failed reads win over an earlier successful check: they never count as a fresh check. */
export const checkState = (check: WebsiteCheck): CheckState =>
  check.error ? 'unavailable' : check.checkedAt ? 'checked' : 'pending'

export const checkLabels: Record<CheckState, string> = {
  checked: 'Checked',
  unavailable: 'Page unavailable',
  pending: 'Not yet checked',
}

const leadIn =
  /^(?:the )?vendor (?:(?:says|states|claims|reports)(?: that)?\s+|(?=(?:advertises|describes|lists|offers)\b))/i

/**
 * Short claim text for the comparison. Its "Vendor claims" header and dated
 * cells already attribute it, so a leading "Vendor says" is dropped here; the
 * profile keeps the full original wording. Claims are cut at a word near 80
 * characters so the offer or price survives; ones only slightly longer stay whole.
 */
export function claimExcerpt(detail: string) {
  const text = observationText(detail).replace(leadIn, '')
  const claim = text.charAt(0).toUpperCase() + text.slice(1)
  return claim.length <= 92 ? claim : excerpt(claim, 80).replace(/[,;:]…$/, '…')
}

/** Compact date for dense layouts; the year appears only when it is not the current one. */
export function shortDate(value: string) {
  return formatDate(value, new Date(value).getUTCFullYear() !== new Date().getUTCFullYear())
}
