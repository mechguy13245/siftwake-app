import type { ReactNode } from 'react'
import { ArrowUpRight } from 'lucide-react'
import type { DiscoveredCompetitor, DiscoveryCoverage, SiteObservation } from '../lib/discovery/types'
import type { DiscoveryDiagnostics, DiscoveryFailureCode } from '../lib/mastra/discovery'
import { formatDate } from './ui'
import './research.css'

// Shared presentation helpers for website research. The Overview and Competitors
// screens both read these, so keep exports and signatures stable.

export const kindLabels: Record<SiteObservation['kind'], string> = {
  positioning: 'Positioning',
  pricing: 'Pricing',
  feature: 'Feature',
  release: 'Release',
}
export const coverageLabels: Record<DiscoveryCoverage['status'], string> = {
  active: 'Active',
  partial: 'Limited coverage',
  'not-connected': 'Not connected',
  blocked: 'Blocked',
}
export const sourceNames: Record<DiscoveryCoverage['id'], string> = {
  websites: 'Websites',
  search: 'Web search',
  reddit: 'Reddit',
  meta: 'Meta ads',
}
export const relationshipLabels: Record<DiscoveredCompetitor['relationship'], string> = {
  direct: 'Direct',
  adjacent: 'Adjacent',
}

export function domain(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
/** Shortens at a word boundary. Callers must keep the full text reachable. */
export function excerpt(text: string, limit = 155) {
  if (text.length <= limit) return text
  const cut = text.slice(0, limit)
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), limit - 25)) + '…'
}
export function checked(value?: string) {
  return value ? formatDate(value, true, true) : 'Not yet checked'
}
/**
 * The scheduled time of the next website check. A time that has already passed
 * (e.g. right after monitoring resumes, before the scheduler runs) reads "Due now"
 * instead of looking like an upcoming check.
 */
export function nextCheckLabel(value: string, now = Date.now()) {
  return Date.parse(value) <= now ? 'Due now' : checked(value)
}
/**
 * Website observations are stored with an attribution prefix such as
 * "Vendor claim observed 2026-12-19: …". Cards show that attribution and the
 * observation date separately, so the visible text drops the repeated prefix.
 * Always pair the result with a visible "Vendor claim" label and date.
 */
export function observationText(detail: string) {
  return detail.replace(/^\s*Vendor claim observed [^:]{1,40}:\s*/i, '')
}
/** Same product, ignoring case and surrounding spaces. */
export function sameProduct(a: string, b: string) {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}
export function isWebUrl(url?: string): url is string {
  if (!url) return false
  try {
    return ['http:', 'https:'].includes(new URL(url).protocol)
  } catch {
    return false
  }
}
/** Opens public sources in a new tab without sending a referrer. Non-web URLs render as text. */
export function SourceLink({
  url,
  children,
  className,
  label,
}: {
  url: string
  children: ReactNode
  className?: string
  /** Accessible name when the visible text alone is ambiguous, e.g. "View source". */
  label?: string
}) {
  if (!isWebUrl(url)) return <span className={className}>{children}</span>
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className={'source-link' + (className ? ' ' + className : '')}
      aria-label={label}
    >
      {children} <ArrowUpRight size={13} aria-hidden />
    </a>
  )
}

type Run = DiscoveryDiagnostics
// Plain language for research-run diagnostics (Overview check history, Settings).
// Raw codes, export state and trace IDs stay under "Technical details".
export const runOperationLabels: Record<Run['operation'], string> = {
  discovery: 'Competitor search',
  monitoring: 'Website check',
}
export const runStageLabels: Record<NonNullable<Run['failureStage']>, string> = {
  target_read: 'Reading your website',
  provider_request: 'Web search',
  report_validation: 'Checking research results',
  domain_validation: 'Verifying competitor websites',
  competitor_read: 'Reading competitor pages',
  monitoring_read: 'Reading monitored pages',
  change_detection: 'Comparing with the baseline',
  unknown_stage: 'Unrecorded step',
}
export const runFailureLabels: Record<DiscoveryFailureCode, string> = {
  internal_error: 'An unexpected error stopped the run',
  read_failed: 'A page could not be read',
  input_invalid: 'The website address was not valid',
  research_not_configured: 'Web research is not set up for this server',
  provider_auth: 'The research service did not accept its credentials',
  provider_rate_limit: 'The research service was busy',
  provider_unavailable: 'The research service was unavailable',
  provider_timeout: 'The research service took too long to respond',
  provider_truncated: 'The research response was cut short',
  provider_paused: 'Research is paused for this account',
  provider_refused: 'The research service declined the request',
  provider_invalid_json: 'The research response could not be read',
  provider_budget_exceeded: 'The research budget for this period is used up',
  provider_response_too_large: 'The research response was too large',
  target_unverified: 'Your product could not be verified from public sources',
  report_invalid_json: 'The research report could not be read',
  report_schema_invalid: 'The research report was incomplete',
  profile_unverified: 'Your product details could not be verified',
  profile_identity_unverified: 'Your product’s identity could not be confirmed',
  profile_category_evidence_unverified: 'Your product category could not be confirmed',
  no_grounded_competitors: 'No competitors with supporting sources were found',
  research_partial: 'Some research steps did not finish',
}
export const runExportLabels: Record<Run['exportState'], string> = {
  local: 'Saved in this workspace. Cloud tracing is not configured.',
  flushed: 'Sent to Mastra. Use the trace ID there to confirm receipt.',
  failed: 'Mastra export failed. Diagnostics are saved in this workspace.',
}
/** Stored server text can still carry ISO days (e.g. older coverage notes); show them as dates. */
export function humanDates(text: string) {
  return text.replace(/\b\d{4}-\d{2}-\d{2}\b(?!T)/g, (day) => formatDate(day))
}
