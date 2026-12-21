import { useLayoutEffect, useId, useRef, type ReactNode } from 'react'
import { useModalHistory } from './modalHistory'
import { X } from 'lucide-react'
import type { Kind, Finding, Observation } from '../lib/types'

export const kindNames: Record<Kind, string> = {
  review: 'App review',
  support: 'Support',
  interview: 'Interview',
  survey: 'Survey',
  event: 'Observed event',
  release: 'Release',
  social: 'Social post',
}
export const actions: Record<Finding['recommendation'], string> = {
  test: 'Test',
  interview: 'Interview',
  watch: 'Watch',
  hold: 'Hold',
}
export const sentiments: Exclude<Observation['sentiment'], 'review'>[] = [
  'negative',
  'mixed',
  'neutral',
  'positive',
]
export const toneLabels = {
  review: 'Needs review',
  positive: 'Positive',
  negative: 'Negative',
  mixed: 'Mixed',
  neutral: 'Neutral',
}
/**
 * Calendar dates (YYYY-MM-DD, e.g. a decision due date) format in UTC so they never move a day,
 * and have no time of day. Timestamps (checks, runs, evidence times) format in the viewer's own
 * time zone without a zone label.
 */
export function formatDate(value: string, year = true, time = false) {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return 'Unknown date'
  const calendar = /^\d{4}-\d{2}-\d{2}$/.test(value)
  return d.toLocaleString('en-US', {
    day: 'numeric',
    month: 'short',
    year: year ? 'numeric' : undefined,
    ...(calendar ? { timeZone: 'UTC' } : time ? { hour: 'numeric', minute: '2-digit' } : {}),
  })
}
export function iso(day = 0) {
  return new Date(Date.now() + day * 86400000).toISOString().slice(0, 10)
}
export function initials(name: string) {
  const parts = name.split(/[\s@._-]/).filter(Boolean)
  return (parts.length > 1 ? parts[0].slice(0, 1) + parts[1].slice(0, 1) : name.slice(0, 2)).toUpperCase()
}
export function Badge({ name, company = false }: { name: string; company?: boolean }) {
  const seed = Array.from(name.toLowerCase()).reduce((sum, l) => ((sum * 13) % 53) + l.charCodeAt(0), 0)
  return (
    <span
      className={'identity ' + (company ? 'identity-main' : 'identity-' + (seed % 7))}
      aria-hidden
      data-initials={initials(name)}
    />
  )
}
export function Brand({ inverse = false }: { inverse?: boolean }) {
  return <span className={'wordmark' + (inverse ? ' wordmark-inverse' : '')}>Siftwake</span>
}
export function Modal({
  title,
  overline,
  close,
  wide = false,
  sheet = false,
  tabs,
  children,
  busy = false,
}: {
  title: string
  overline?: string
  close: () => void
  wide?: boolean
  /** Full-height side sheet on the dark navigation surface. */
  sheet?: boolean
  tabs?: ReactNode
  children: ReactNode
  busy?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useModalHistory(ref, close, busy)
  useLayoutEffect(() => {
    const d = ref.current!
    d.showModal()
    d.querySelector<HTMLElement>('[data-first]')?.focus()
    return () => d.close()
  }, [])
  const variant = sheet ? ' sheet' : tabs ? ' wide finding-dialog' : wide ? ' wide' : ''
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className={'dialog' + variant}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) {
          const r = ref.current.getBoundingClientRect()
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close()
        }
      }}
    >
      <div className="dialog-in">
        <div className="dialog-title">
          <div>
            {overline && <div className="eyebrow">{overline}</div>}
            <h2 id={id}>{title}</h2>
          </div>
          <button
            className="btn icon quiet"
            disabled={busy}
            type="button"
            aria-label="Close dialog"
            onClick={close}
          >
            <X size={18} />
          </button>
        </div>
        {tabs}
        {tabs ? <div className="finding-body">{children}</div> : children}
      </div>
    </dialog>
  )
}
export function Empty({
  icon,
  title,
  body,
  children,
  headingLevel = 3,
}: {
  icon: ReactNode
  title: string
  body: string
  children?: ReactNode
  /** Use 2 when the empty state is the first section heading below the page h1. */
  headingLevel?: 2 | 3
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <Heading>{title}</Heading>
      <p>{body}</p>
      {children}
    </div>
  )
}
export function Chip({ label, tone = 'neutral' }: { label: string; tone?: string }) {
  return <span className={'chip tone-' + tone}>{label}</span>
}
export function ErrorText({ message }: { message?: string }) {
  return message ? (
    <div role="alert" className="error-text">
      {message}
    </div>
  ) : null
}
export function WebLink({ url, children }: { url?: string; children: ReactNode }) {
  if (!url || !/^https?:\/\//i.test(url)) return null
  return (
    <a href={url} target="_blank" rel="noreferrer nofollow" className="inline-link">
      {children}
    </a>
  )
}
export function TopicCredit({ url }: { url?: string }) {
  return (
    <p className="footnote">
      GNOME Discourse · <WebLink url={url}>Original topic and author</WebLink> ·{' '}
      <WebLink url="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</WebLink>
      <br />
      Excerpt shortened and filtered for privacy. Country unknown.
    </p>
  )
}
export function formatCount(n: number, word: string, plural = word + 's') {
  return n.toLocaleString('en-US') + ' ' + (n === 1 ? word : plural)
}
