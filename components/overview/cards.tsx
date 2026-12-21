import type { ReactNode } from 'react'
import { Check, ChevronDown, Clock3, Radio } from 'lucide-react'
import type { DiscoveredCompetitor, Discovery, SiteChange, SiteObservation } from '../../lib/discovery/types'
import { Badge, formatDate } from '../ui'
import {
  SourceLink,
  checked,
  domain,
  kindLabels,
  nextCheckLabel,
  observationText,
  relationshipLabels,
} from '../research'
import styles from './cards.module.css'

// Card bodies only: the list or grid that renders a card supplies its border and padding.

const checkLabels = {
  active: 'Website checked',
  partial: 'Page unavailable',
  pending: 'Not yet checked',
} as const

/** Time of day in UTC, matching the dates elsewhere in the workspace. */
export function timeOfDay(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

/** Compact cards clamp the reason to two lines; opening Research details shows it in full. */
export function CompetitorCard({
  competitor,
  compact = false,
}: {
  competitor: DiscoveredCompetitor
  compact?: boolean
}) {
  const state = competitor.error ? 'partial' : competitor.checkedAt ? 'active' : 'pending'
  const verification = competitor.domainVerification
  return (
    <article className={styles.competitor} data-compact={compact || undefined}>
      <div className={styles.competitorHead}>
        <Badge name={competitor.name} />
        <div className={styles.competitorName}>
          <h4>
            <SourceLink url={competitor.url} className={styles.nameLink}>
              {competitor.name}
            </SourceLink>
          </h4>
          <span className={styles.domain}>{domain(competitor.url)}</span>
        </div>
        <span className={styles.relationship} data-relationship={competitor.relationship}>
          {relationshipLabels[competitor.relationship]}
        </span>
      </div>
      <p className={styles.reason}>{competitor.reason}</p>
      <div className={styles.competitorFoot}>
        <span className={styles.checkState} data-state={state}>
          {state === 'active' ? <Check size={13} aria-hidden /> : <Clock3 size={13} aria-hidden />}
          {checkLabels[state]}
        </span>
        <details className={styles.details}>
          <summary>
            Research details <ChevronDown size={13} aria-hidden />
          </summary>
          <div className={styles.detailsBody}>
            <span className={styles.label}>Sources</span>
            {competitor.citations.length ? (
              <div className={styles.links}>
                {competitor.citations.map((citation, i) => (
                  <SourceLink key={citation.url + i} url={citation.url}>
                    {citation.title || 'Source ' + (i + 1)}
                  </SourceLink>
                ))}
              </div>
            ) : (
              <p className={styles.note}>No citations were saved for this suggestion.</p>
            )}
            {verification &&
              (verification.status === 'directory_match' && verification.source ? (
                <>
                  <p className={styles.note}>
                    Website also listed in Wikidata. This supports the match but does not prove ownership.
                  </p>
                  <div className={styles.links}>
                    <SourceLink url={verification.source}>Wikidata entry</SourceLink>
                  </div>
                </>
              ) : (
                <p className={styles.note}>
                  Suggested website; no unambiguous company-directory match was found.
                </p>
              ))}
            <p className={styles.note}>
              {competitor.error
                ? 'Website check: ' + competitor.error
                : 'Website checked: ' + checked(competitor.checkedAt)}
            </p>
          </div>
        </details>
      </div>
    </article>
  )
}

/** A dated vendor claim. Compact cards clamp the text; the Product insights view shows it in full. */
export function InsightCard({
  observation,
  compact = false,
  wide = false,
  showProduct = true,
  level = 4,
}: {
  observation: SiteObservation
  compact?: boolean
  /** A full-width list row: type, claim and attribution side by side where space allows. */
  wide?: boolean
  showProduct?: boolean
  level?: 4 | 5
}) {
  const Title = level === 5 ? 'h5' : 'h4'
  return (
    <article className={styles.insight} data-compact={compact || undefined} data-wide={wide || undefined}>
      <div className={styles.insightMeta}>
        <span className={styles.kind} data-kind={observation.kind}>
          {kindLabels[observation.kind]}
        </span>{' '}
        {showProduct && <span className={styles.product}>{observation.product}</span>}
      </div>
      <Title className={styles.insightTitle}>{observation.title}</Title>
      <p className={styles.insightText}>{observationText(observation.detail)}</p>
      <div className={styles.insightFoot}>
        <span>
          Vendor claim · <time dateTime={observation.observedAt}>{formatDate(observation.observedAt)}</time>
        </span>
        <SourceLink
          url={observation.url}
          className={styles.sourceLink}
          label={'View source for ' + observation.title}
        >
          View source
        </SourceLink>
      </div>
    </article>
  )
}

/** A recorded website change. The preview keeps the comparison behind "Compare change". */
export function ChangeCard({ change, expanded = false }: { change: SiteChange; expanded?: boolean }) {
  const diff = (
    <dl className={styles.diff}>
      <div>
        <dt>Before</dt>
        <dd>{change.before}</dd>
      </div>
      <div>
        <dt>Now</dt>
        <dd>{change.after}</dd>
      </div>
    </dl>
  )
  const source = (
    <SourceLink url={change.url} className={styles.sourceLink}>
      View changed page
    </SourceLink>
  )
  return (
    <article className={styles.change}>
      <div className={styles.changeMeta}>
        <strong>{change.product}</strong>{' '}
        <time dateTime={change.detectedAt}>
          {expanded ? timeOfDay(change.detectedAt) : formatDate(change.detectedAt)}
        </time>
      </div>
      <h4 className={styles.changeTitle}>{change.title}</h4>
      {expanded ? (
        <>
          {diff}
          {source}
        </>
      ) : (
        <details className={styles.inlineDetails}>
          <summary>
            Compare change <ChevronDown size={13} aria-hidden />
          </summary>
          {diff}
          <p className={styles.note}>Detected {checked(change.detectedAt)}</p>
          {source}
        </details>
      )}
    </article>
  )
}

/** Shown until a later website check records a difference from the saved pages. */
export function Baseline({ discovery }: { discovery: Discovery }) {
  const next = discovery.monitoring
    ? discovery.nextCheck
      ? 'Next check · ' + nextCheckLabel(discovery.nextCheck)
      : 'Next check is not scheduled'
    : 'Monitoring is paused'
  return (
    <div className={styles.baseline}>
      <span className={styles.baselineIcon} aria-hidden>
        <Radio size={16} />
      </span>
      <div className={styles.baselineText}>
        <h4>
          {discovery.lastDiscovered
            ? 'Baseline saved ' + formatDate(discovery.lastDiscovered)
            : 'Watching for changes'}
        </h4>
        <p>No changes recorded yet. Later website checks compare pages with the saved baseline.</p>
        <p className={styles.baselineNext}>
          <Clock3 size={13} aria-hidden />
          {next}
        </p>
      </div>
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  children,
}: {
  icon?: ReactNode
  title: string
  children?: ReactNode
}) {
  return (
    <div className={styles.empty}>
      {icon && (
        <span className={styles.emptyIcon} aria-hidden>
          {icon}
        </span>
      )}
      <h4>{title}</h4>
      {children}
    </div>
  )
}
