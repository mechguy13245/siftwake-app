import type { Workspace, Evidence, Observation } from '../lib/types'
import { sentiments } from './ui'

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
