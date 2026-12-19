import { useLayoutEffect, useId, useRef, type ReactNode } from 'react'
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
export const sentiments: Observation['sentiment'][] = ['negative', 'mixed', 'neutral', 'positive']
export const toneLabels = { positive: 'Positive', negative: 'Negative', mixed: 'Mixed', neutral: 'Neutral' }
export function formatDate(value: string, year = true, time = false) {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return 'Unknown date'
  return d.toLocaleString('en-US', {
    day: 'numeric',
    month: 'short',
    year: year ? 'numeric' : undefined,
    timeZone: 'UTC',
    ...(time ? { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' } : {}),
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
export function Brand() {
  return (
    <span className="wordmark">
      <svg aria-hidden width={30} height={30} viewBox="0 0 32 32">
        {Array.from({ length: 12 }, (_, i) => (
          <path
            key={i}
            fill="currentColor"
            transform={`rotate(${i * 30} 16 16)`}
            d="M14 1.3 17.85 0 17.85 10.4 14 11.65Z"
          />
        ))}
      </svg>
      Helion<span>Intel</span>
    </span>
  )
}
export function Modal({
  title,
  overline,
  close,
  wide = false,
  children,
  busy = false,
}: {
  title: string
  overline?: string
  close: () => void
  wide?: boolean
  children: ReactNode
  busy?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useLayoutEffect(() => {
    const d = ref.current!
    d.showModal()
    d.querySelector<HTMLElement>('[data-first]')?.focus()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className={wide ? 'dialog wide' : 'dialog'}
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
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Empty({
  icon,
  title,
  body,
  children,
}: {
  icon: ReactNode
  title: string
  body: string
  children?: ReactNode
}) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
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
export function formatCount(n: number, word: string, plural = word + 's') {
  return n.toLocaleString('en-US') + ' ' + (n === 1 ? word : plural)
}
