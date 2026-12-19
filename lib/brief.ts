import type { Decision, Finding, Workspace } from './types'

export const decisionNames = {
  test: 'Test',
  interview: 'Interview',
  watch: 'Watch',
  hold: 'On hold',
  dismiss: 'Dismissed',
}
export function currentDecision(w: Workspace, f: Finding) {
  const latest = w.decisions.find((d) => d.findingId === f.id)
  return latest?.status === 'invalidated' ? undefined : latest
}
export function outcome(d: Decision) {
  if (!d.result) return ''
  const count = d.numerator !== undefined && d.denominator ? d.numerator + ' of ' + d.denominator + ' · ' : ''
  return count + d.result
}
export function decisionSummary(d: Decision) {
  const closed = d.action === 'dismiss' || d.action === 'hold'
  return [
    d.notes && 'Reason — ' + d.notes,
    !closed && d.test && 'Plan — ' + d.test,
    !closed && d.owner && 'Owner — ' + d.owner + (d.due && d.status === 'planned' ? ' · Due ' + d.due : ''),
    d.action === 'test' && d.shippedAt && 'Launched — ' + d.shippedAt.slice(0, 10),
    d.result && 'Result — ' + outcome(d),
    d.followUp && 'Follow-up — ' + d.followUp,
  ].filter((s): s is string => !!s)
}
export function inScope(w: Workspace, f: Finding) {
  return w.analysis?.focus?.ids.includes(f.id) ?? true
}
export function questionGap(w: Workspace) {
  const focus = w.analysis?.focus
  if (!focus || focus.ids.length) return ''
  const goal = focus.themes.includes('Account access')
    ? 'Ask someone to describe their last sign-in attempt, including whether a reset email arrived and the link worked.'
    : 'Ask someone in this market to show the last time they tried the task. Record the step they reached and what happened.'
  return 'No matching feedback for this question in ' + w.product.country + '. ' + goal
}
export function headline(w: Workspace) {
  const top = w.analysis?.findings[0]
  if (!top) return undefined
  if (questionGap(w)) return 'More evidence needed'
  const decision = currentDecision(w, top)
  return decision ? decisionNames[decision.action] + ' · ' + top.theme : top.title
}
export function exportBlockers(w: Workspace, today: string) {
  const used = new Set(w.evidence.map((e) => e.sourceId))
  return w.sources.filter(
    (s) => used.has(s.id) && (s.provider === 'gnome' || !s.exportAllowed || s.expires < today),
  )
}
