import {
  Activity,
  CirclePause,
  CircleX,
  ClipboardList,
  Eye,
  FlaskConical,
  LifeBuoy,
  MessageCircle,
  MessagesSquare,
  Mic,
  Star,
  Tag,
  type LucideIcon,
} from 'lucide-react'
import type { Workspace, Evidence, Observation, Kind, Decision } from '../lib/types'
import { decisionSummary } from '../lib/brief'
import { formatDate, sentiments } from './ui'

export function organize(w: Workspace) {
  const rows = new Map(w.evidence.map((e) => [e.id, e]))
  const observations = new Map<string, Observation[]>()
  for (const o of w.analysis?.observations ?? []) {
    const group = observations.get(o.evidenceId)
    if (group) group.push(o)
    else observations.set(o.evidenceId, [o])
  }
  function tone(id: string, theme?: string) {
    const list = observations.get(id)
    if (!list?.length) return undefined
    if (theme) return list.find((o) => o.theme === theme)?.sentiment
    const active = new Set(list.map((o) => o.sentiment).filter((t) => t !== 'neutral'))
    return active.size > 1 ? 'mixed' : (active.values().next().value ?? 'neutral')
  }
  function getRows(ids: string[]) {
    return Array.from(new Set(ids)).flatMap((id) => rows.get(id) ?? [])
  }
  function tally(entries: Evidence[], theme?: string) {
    const counts = { negative: 0, mixed: 0, neutral: 0, positive: 0, review: 0, unclassified: 0 }
    for (const entry of entries) counts[tone(entry.id, theme) ?? 'unclassified']++
    return counts
  }
  return { rows, observations, tone, getRows, tally }
}
export type Index = ReturnType<typeof organize>
export const chartTones = [...sentiments, 'review' as const, 'unclassified' as const]

export const kindIcons: Record<Kind, LucideIcon> = {
  review: Star,
  support: LifeBuoy,
  interview: Mic,
  survey: ClipboardList,
  event: Activity,
  release: Tag,
  social: MessageCircle,
}
export const actionIcons: Record<Decision['action'], LucideIcon> = {
  test: FlaskConical,
  interview: MessagesSquare,
  watch: Eye,
  hold: CirclePause,
  dismiss: CircleX,
}

// decisionSummary lines read "Label — value"; split them for a label/value layout.
export function decisionLines(d: Decision) {
  return decisionSummary(d).map((line) => {
    const at = line.indexOf(' — ')
    return at > 0 ? { label: line.slice(0, at), value: line.slice(at + 3) } : { label: 'Note', value: line }
  })
}

// Month and day, plus the year only when it is not the current one.
export function shortDate(value: string) {
  return formatDate(value, new Date(value).getUTCFullYear() !== new Date().getUTCFullYear())
}
