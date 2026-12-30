import { isDeepStrictEqual } from 'node:util'
import type { AnalysisInput, Analysis, Evidence, Observation, Finding } from './types'
import { matchQuestion } from './focus'
import { MODEL } from './ai/model'
import { topics } from './ai/topics'
import { observe, identify, manualObservation, sections } from './ai/observations'
import { contextOnly, excluded, unclassified, unknown } from './classification'
import { compact, reviewTrends } from './ai/trends'

type Entry = { e: Evidence; o: Observation }
const label = (n: number, unit: string) => n + ' ' + unit + (n === 1 ? '' : 's')
const key = (e: Evidence) =>
  JSON.stringify([
    compact(e.product),
    e.country,
    e.language,
    compact(e.text),
    e.kind === 'event' ? e.date : e.kind === 'release' ? 'release' : null,
  ])
const deduplicate = (items: Entry[]) => {
  const seen = new Set<string>()
  return items.filter(({ e }) => {
    const k = key(e)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

function authorized(input: AnalysisInput) {
  const active = new Set(
    input.sources
      .filter((s) => s.enabled && s.policy.trim() && s.expires >= input.now.slice(0, 10))
      .map((s) => s.id),
  )
  const rows = input.evidence.filter(
    (e) => active.has(e.sourceId) && e.expiresAt > input.now && e.date <= input.now && e.text.trim(),
  )
  if (new Set(rows.map((e) => e.id)).size !== rows.length) throw new Error('Duplicate evidence identity')
  return rows
}
function finding(input: AnalysisInput, rows: Evidence[], theme: string, group: Entry[]) {
  const topic = topics.find((t) => t.theme === theme)
  const distinct = deduplicate(group)
  const local = (r: Entry) => compact(r.e.product) === compact(input.product.name)
  const observed = distinct.filter(
    (r) =>
      local(r) &&
      r.e.kind === 'event' &&
      r.e.country === input.product.country &&
      r.e.denominator &&
      r.e.numerator !== undefined &&
      r.e.numerator <= r.e.denominator &&
      r.e.numerator >= 0,
  )
  const reports = distinct.filter(({ e }) => e.kind !== 'event' && e.kind !== 'release')
  const praise = reports.filter((r) => r.o.sentiment === 'positive')
  const friction = reports.filter((r) => r.o.sentiment === 'negative' || r.o.sentiment === 'mixed')
  const focus = friction.filter((r) => r.e.country === input.product.country)
  const own = focus.filter(local)
  const external = focus.length > own.length
  const observedFriction = observed.find((r) => r.o.barrier && r.e.numerator! > 0)
  const products = new Set(friction.map((r) => compact(r.e.product))).size
  // One observed failure, even with many competitor reports, cannot stand in
  // for repeated reports from customers using the team's own product.
  const compelling = own.length >= 2 && external
  const corroborated = compelling && (observedFriction?.e.numerator ?? 0) >= 2
  // Keep other markets visible as context, but don't let them tip the decision
  // for the selected market, either by drowning out praise or suppressing a test.
  const marketPraise = praise.filter((r) => r.e.country === input.product.country)
  const unresolved = reports.filter(
    (r) => r.e.country === input.product.country && r.o.sentiment === 'neutral',
  )
  // A neutral label can hide implicit praise or frustration. Only propose a test
  // if the balance still holds when every uncertain report counts against it.
  const clearMajority = focus.length > marketPraise.length + unresolved.length
  // Credits are also used for non-editing tasks. A billing complaint alone
  // does not support a proposal to change the correction workflow.
  const grounded =
    theme !== 'Correction costs' ||
    focus.some(({ o }) =>
      /\b(?:correct\w*|fix\w*|edit\w*|redo\w*|retri\w*|retry|retake\w*|regenerat\w*|revis\w*|mistakes?|repair\w*|change\w*)\b/i.test(
        o.excerpt,
      ),
    )
  const test = !!topic && grounded && compelling && clearMajority
  const hypothesis =
    topic?.hypothesis ??
    'The comments may describe a shared obstacle. Confirm that people are trying to complete the same task.'
  const recommendation: Finding['recommendation'] = !reports.length
    ? 'hold'
    : test
      ? 'test'
      : friction.length || reports.some((r) => r.o.goal) || (unresolved.length > 0 && !marketPraise.length)
        ? 'interview'
        : 'watch'
  const confidence: Finding['confidence'] =
    test && corroborated ? 'high' : topic && clearMajority && focus.length >= 2 ? 'medium' : 'low'
  const trends = reviewTrends(input, rows, new Set(group.map((r) => r.e.id)))
  const ids = new Set(praise.map((r) => r.e.id))
  // Only contrast strictly positive accounts with a stated obstacle. A
  // positive-only topic still needs supporting citations of its own.
  const split = friction.length > 0
  const event = observedFriction || observed[0]
  let summary = friction.length
    ? label(friction.length, 'friction report') + ' across ' + label(products, 'product') + '.'
    : label(reports.length, 'feedback item') + ' with no clear complaint.'
  if (split && praise.length)
    summary += ' ' + label(praise.length, 'positive account') + ' on the same topic.'
  if (unresolved.length && !clearMajority)
    summary +=
      ' Check ' +
      label(unresolved.length, 'neutral report') +
      ' in the focus market for missed praise or criticism.'
  if (event)
    summary += ' Separate first-party count of ' + event.e.numerator + ' in ' + event.e.denominator + '.'
  else if (reports.length) summary += ' No matching first-party event.'
  else summary = 'Context only. Ask customers how the change affected their task.'
  if (focus.length < friction.length || marketPraise.length < praise.length)
    summary +=
      ' ' +
      label(focus.length, 'friction report') +
      ' and ' +
      label(marketPraise.length, 'positive account') +
      ' in the focus market.'
  let title = topic?.title ?? 'Investigate ' + theme.toLowerCase()
  if (recommendation === 'interview' && topic) title = 'Investigate ' + theme.toLowerCase()
  if (recommendation === 'watch') title = 'Monitor ' + theme.toLowerCase()
  else if (recommendation === 'hold') title = 'Wait for feedback on ' + theme.toLowerCase()
  const item: Finding = {
    id: theme.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    theme,
    title,
    summary,
    confidence,
    recommendation,
    evidenceIds: distinct.filter((r) => !split || !ids.has(r.e.id)).map((r) => r.e.id),
    counterIds: split ? praise.map((r) => r.e.id) : [],
    hypothesis,
    test: test
      ? topic!.test
      : recommendation === 'interview'
        ? 'Ask five people to show the last time this happened. Record the obstacle, any workaround and what they actually finished.'
        : 'Collect a matching first-party example and a conflicting account before deciding on a change.',
    metric: test ? topic!.metric : 'Participants showing the same obstacle unaided out of all interviewed',
    guardrail: test ? topic!.guardrail : 'Do not infer demand or willingness to pay from complaint volume',
    trends,
  }
  const focusProducts = new Set(focus.map((r) => compact(r.e.product))).size
  const tier = corroborated
    ? 5
    : own.length >= 2
      ? 4
      : focusProducts >= 2
        ? 3
        : focus.length
          ? 2
          : reports.length
            ? 1
            : 0
  return {
    item,
    score:
      tier * 10000 +
      (test ? 5000 : 0) +
      (trends.some((t) => t.alert) ? 2000 : 0) +
      focus.length +
      friction.length * 0.1,
  }
}

const rankingVersion = 5
function compile(input: AnalysisInput, rows: Evidence[], observations: Observation[]): Analysis {
  const byId = new Map(rows.map((r) => [r.id, r]))
  const groups = new Map<string, Entry[]>()
  for (const o of observations) {
    if (o.theme === unclassified || o.theme === unknown || o.theme === contextOnly) continue
    const items = groups.get(o.theme) ?? []
    items.push({ o, e: byId.get(o.evidenceId)! })
    groups.set(o.theme, items)
  }
  const findings = [...groups]
    .map(([t, items]) => finding(input, rows, t, items))
    .sort((a, b) => b.score - a.score)
    .map((r) => r.item)
  const focus = matchQuestion(input.product, findings, rows)
  const relevant = new Set(focus.ids)
  findings.sort((a, b) => Number(relevant.has(b.id)) - Number(relevant.has(a.id)))
  const skipped = observations.filter((o) => o.theme === unknown || o.theme === unclassified).length
  const summary =
    label(rows.length, 'record') +
    ' reviewed. ' +
    label(findings.length, 'theme') +
    ' identified. ' +
    label(focus.count, 'feedback item') +
    ' linked to this question in ' +
    input.product.country +
    '.'
  return {
    rankingVersion,
    focus,
    model: MODEL,
    generatedAt: input.now,
    findings,
    observations,
    summary:
      summary + (skipped ? ' ' + skipped + (skipped === 1 ? ' needs' : ' need') + ' manual review.' : ''),
  }
}

export async function analyze(input: AnalysisInput): Promise<Analysis> {
  const rows = authorized(input)
  const fixedTopicsOnly = new Set(input.sources.filter((s) => s.provider === 'gnome').map((s) => s.id))
  const observations = await identify(rows, fixedTopicsOnly)
  return compile(input, rows, observations)
}

// Legacy approvals survive if the visible result still matches today's rules.
// Reuse saved topic assignments, without running inference during a read.
export function analysisRulesChanged(input: AnalysisInput, saved: Analysis) {
  if (saved.rankingVersion === rankingVersion) return false
  try {
    validateAnalysis({ ...input, now: saved.generatedAt }, saved)
    return false
  } catch {
    return true
  }
}

// Rebuild every count, claim, experiment and source reference before using
// a saved draft. A topic assignment is a model hypothesis, not a verified fact.
export function validateAnalysis(input: AnalysisInput, result: Analysis): void {
  const rows = authorized(input)
  const byId = new Map(rows.map((r) => [r.id, r]))
  const grouped = new Map<string, Set<string>>()
  const fail = () => {
    throw new Error('Unverifiable analysis. Recompute the brief.')
  }
  for (const o of result.observations) {
    const row = byId.get(o.evidenceId)
    if (!row || !o.excerpt || !row.text.includes(o.excerpt) || o.excerpt.length > 260) return fail()
    if (row.classification) {
      if (grouped.has(row.id) || !isDeepStrictEqual(o, manualObservation(row))) return fail()
      grouped.set(row.id, new Set([o.theme]))
      continue
    }
    const spans = sections(row)
    if (spans.length ? !spans.includes(o.excerpt) : row.text.slice(0, 260) !== o.excerpt) return fail()
    const t = topics.find((t) => t.theme === o.theme)
    const word = /^Related · ([a-z]{5,24})$/.exec(o.theme)?.[1]
    if (word && input.sources.some((s) => s.id === row.sourceId && s.provider === 'gnome')) return fail()
    if (excluded(row) !== (o.theme === unclassified)) return fail()
    if (
      !t &&
      o.theme !== unknown &&
      o.theme !== unclassified &&
      !(word && o.excerpt.toLowerCase().includes(word))
    )
      return fail()
    if (t?.requires && !t.requires.test(o.excerpt)) return fail()
    const themes = grouped.get(row.id) ?? new Set()
    if (themes.has(o.theme) || themes.size >= 2) return fail()
    themes.add(o.theme)
    grouped.set(row.id, themes)
  }
  if (grouped.size !== rows.length) return fail()
  for (const o of result.observations) {
    const row = byId.get(o.evidenceId)!
    if (row.classification) continue
    if (!isDeepStrictEqual(o, observe(row, o.theme, o.excerpt, grouped.get(row.id)!.size === 1)))
      return fail()
  }
  const expected = compile(input, rows, result.observations)
  if (result.rankingVersion === undefined) delete expected.rankingVersion
  else if (result.rankingVersion === 2 || result.rankingVersion === 4)
    expected.rankingVersion = result.rankingVersion
  if (!isDeepStrictEqual(result, expected)) return fail()
}
