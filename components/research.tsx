import type { ReactNode } from 'react'
import { ArrowUpRight } from 'lucide-react'
import type { DiscoveredCompetitor, DiscoveryCoverage, SiteObservation } from '../lib/discovery/types'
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
