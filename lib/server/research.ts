import { currentDecision, decisionNames, decisionSummary, inScope, questionGap } from '../brief'
import { quality, recordRun as recordEvaluation } from './diagnostics'
import { withResearchTrace, type ResearchMetrics } from '../mastra'
import { randomUUID } from 'node:crypto'
import type { State } from './db'
import type {
  Evidence,
  RecordInput,
  Source,
  Run,
  AnalysisInput,
  Decision,
  DecisionRecord,
  Finding,
} from '../types'
import { expect, Problem } from './db'
import { analyze, analysisRulesChanged, validateAnalysis } from '../analysis'
import { normalize, configured, scan } from '../collect'
import { SourceError } from '../connectors/records'
import { date, iso, day } from './example'
import { evidenceImpact } from '../decisions'
import { z } from 'zod'

export function approvedConfig(w: State, s: Source) {
  if (s.provider === 'manual') return true
  if (w.demo || !s.configKey) return false
  if (s.provider === 'gnome')
    return configured(s) && [w.product.name, ...w.product.competitors.map((c) => c.name)].includes(s.product)
  return (
    process.env[s.configKey + '_WORKSPACE'] === w.id &&
    process.env[s.configKey + '_PROVIDER'] === s.provider &&
    configured(s)
  )
}
export function needsPurge(w: State) {
  return (
    w.sources.some((s) => s.enabled && s.expires < date()) || w.evidence.some((e) => e.expiresAt <= iso())
  )
}
// A saved alert must not be reused across different complete UTC windows.
export function windowChanged(w: State) {
  return (
    !!w.analysis &&
    ((w.analysis.generatedAt.slice(0, 10) !== date() &&
      w.analysis.findings.some((f) => f.trends.some((t) => t.alert))) ||
      analysisRulesChanged(currentInput(w), w.analysis))
  )
}
export function noteEvidenceChange(w: State, e: Evidence, fields: string[]) {
  const change = { at: iso(), evidenceId: e.id, revision: e.revision, fields }
  for (const d of w.decisions) {
    if (!d.evidenceIds.includes(e.id)) continue
    d.evidenceChanges ??= []
    d.evidenceChanges.push(change)
  }
  delete w.analysis
  delete w.approved
}
function invalidate(w: State, ids: Set<string>) {
  for (const d of w.decisions)
    if (d.evidenceIds.some((id) => ids.has(id))) {
      Object.assign(d, {
        title: 'Source changed or removed',
        status: 'invalidated',
        owner: '',
        due: '',
        notes: '',
        hypothesis: '',
        test: '',
        metric: '',
        baseline: '',
        guardrail: '',
        evidenceIds: [],
      })
      delete d.reviews
      delete d.corrections
      delete d.evidenceChanges
      delete d.shippedAt
      delete d.followUp
      delete d.result
      delete d.numerator
      delete d.denominator
    }
  delete w.analysis
  delete w.approved
}
export function remove(w: State, ids: Set<string>) {
  if (!ids.size) return
  invalidate(w, ids)
  w.evidence = w.evidence.filter((e) => !ids.has(e.id))
}
export function purge(w: State) {
  const expired = new Set(w.sources.filter((s) => s.expires < date()).map((s) => s.id))
  for (const s of w.sources)
    if (expired.has(s.id)) {
      s.enabled = false
      delete w.cursors[s.id]
      delete s.since
    }
  remove(
    w,
    new Set(w.evidence.filter((e) => expired.has(e.sourceId) || e.expiresAt <= iso()).map((e) => e.id)),
  )
}
export function currentInput(w: State): AnalysisInput {
  return { product: w.product, evidence: w.evidence, sources: w.sources, now: iso() }
}
export async function refresh(w: State) {
  delete w.analysis
  delete w.approved
  delete w.analysisError
  if (!w.evidence.length) return
  const input = currentInput(w)
  const started = performance.now()
  const elapsed = (t: number) => Math.max(0, Math.round(performance.now() - t))
  const timings = { analysisMs: 0, validationMs: 0, evaluationMs: 0 }
  const timed = async <T>(key: keyof typeof timings, fn: () => T | Promise<T>) => {
    const start = performance.now()
    try {
      return await fn()
    } finally {
      timings[key] = elapsed(start)
    }
  }
  const traced = await withResearchTrace(async (stage, score) => {
    let metrics: ResearchMetrics = {
      validation: 0,
      citationCoverage: 0,
      classifiedShare: 0,
      counterpointShare: 0,
    }
    try {
      const analysis = await timed('analysisMs', () => stage('analysis', () => analyze(input)))
      await timed('validationMs', () => stage('validation', () => validateAnalysis(input, analysis)))
      w.analysis = analysis
      metrics = quality(analysis)
    } catch {
      w.analysisError =
        'Analysis stopped. Verify the local model assets and retry. No unverified brief was saved.'
    }
    await timed('evaluationMs', () => stage('evaluation', () => score(metrics)))
    return metrics
  })
  const a = w.analysis as import('../types').Analysis | undefined
  try {
    await recordEvaluation(w, {
      traceId: traced.traceId,
      exportState: traced.exportState,
      at: input.now,
      durationMs: elapsed(started),
      ...timings,
      ...traced.value,
      status: a ? 'ok' : 'error',
      records: a ? new Set(a.observations.map((o) => o.evidenceId)).size : 0,
      findings: a?.findings.length ?? 0,
    })
  } catch {
    console.warn('Unable to retain analysis measurements.')
  }
}
export function ensureBrief(w: State) {
  expect(w.analysis, 'Generate a brief first.')
  expect(w.analysis.findings.length, 'More evidence is needed before review.')
  const input = { ...currentInput(w), now: w.analysis.generatedAt }
  try {
    validateAnalysis(input, w.analysis)
  } catch {
    throw new Problem('Evidence changed. Regenerate your brief.', 409)
  }
}
const contentKey = (e: RecordInput) =>
  JSON.stringify([
    e.product.toLowerCase(),
    e.kind,
    e.country,
    e.language,
    e.text.trim().toLowerCase().replace(/\s+/g, ' '),
    e.kind === 'event' ? [e.date, e.numerator, e.denominator] : null,
  ])
// A renewal only affects new records. Editing must never extend a retained copy.
export function expiry(s: Source, importedAt: string, observed: string, previous?: string) {
  const start =
    s.provider === 'manual' ? Date.parse(importedAt) : Math.min(Date.parse(importedAt), Date.parse(observed))
  return new Date(
    Math.min(
      previous ? Date.parse(previous) : Infinity,
      start + s.retentionDays * day,
      Date.parse(s.expires) + day,
    ),
  ).toISOString()
}
export function ingest(
  w: State,
  s: Source,
  rows: RecordInput[],
  errors: string[] = [],
  deletedIds: string[] = [],
  editing?: string,
  rowNumbers?: number[],
): Run {
  expect(s.enabled && s.expires >= date(), 'Source is paused or expired.')
  const run: Run = {
    id: randomUUID(),
    sourceId: s.id,
    at: iso(),
    status: 'success',
    accepted: 0,
    updated: 0,
    duplicates: 0,
    deleted: 0,
    errors: [...errors],
  }
  const deletes = new Set(deletedIds)
  const removed = new Set(
    w.evidence
      .filter((e) => e.sourceId === s.id && e.externalId && deletes.has(e.externalId))
      .map((e) => e.id),
  )
  run.deleted = removed.size
  remove(w, removed)
  const touched = new Set<string>()
  const records = new Map(w.evidence.map((e) => [e.id, e]))
  const sameSource = w.evidence.filter((e) => e.sourceId === s.id)
  const ext = new Map(sameSource.filter((e) => e.externalId).map((e) => [e.externalId!, e.id]))
  const fingerprint = (row: RecordInput) =>
    s.provider === 'manual' || !row.externalId ? contentKey(row) : row.externalId
  const seen = new Map(sameSource.map((e) => [fingerprint(e), e.id]))
  for (const [i, raw] of rows.entries()) {
    const row = normalize(raw)
    const rowNumber = rowNumbers?.[i] ?? i + 1
    const known = [w.product.name, ...w.product.competitors.map((c) => c.name)].find(
      (n) => n.toLowerCase() === row.product.toLowerCase(),
    )
    if (!known || (row.kind === 'event' && known !== w.product.name)) {
      run.errors.push(
        'Row ' +
          rowNumber +
          (known
            ? ' requires a first-party product for observed events.'
            : ' needs your product or a competitor in your research focus.'),
      )
      continue
    }
    row.product = known
    if (row.externalId && deletes.has(row.externalId)) continue
    const matched = row.externalId ? ext.get(row.externalId) : undefined
    if (editing && matched && matched !== editing)
      throw new Problem('This external ID belongs to another record.')
    const id = editing || matched || randomUUID()
    const old = records.get(id)
    const hash = fingerprint(row)
    const impact = old && evidenceImpact(old, row)
    if ((impact && !impact.fields.length) || (seen.has(hash) && seen.get(hash) !== id)) {
      if (editing && seen.get(hash) !== id)
        throw new Problem('Another record already contains this feedback.')
      if (old && impact?.fields.length) {
        invalidate(w, new Set([id]))
        records.delete(id)
        seen.delete(fingerprint(old))
        if (old.externalId) ext.delete(old.externalId)
        run.deleted++
      }
      run.duplicates++
      continue
    }
    if (!old && records.size >= 1500) {
      run.errors.push('Row ' + rowNumber + ' exceeds the 1,500 record limit. Reduce the retention window.')
      continue
    }
    const importedAt = old?.importedAt || run.at
    const expiresAt = expiry(s, importedAt, row.date, old?.expiresAt)
    if (expiresAt <= run.at) {
      if (old) {
        invalidate(w, new Set([id]))
        records.delete(id)
        seen.delete(fingerprint(old))
        if (old.externalId) ext.delete(old.externalId)
        run.deleted++
      }
      continue
    }
    const e: Evidence = {
      ...row,
      id,
      sourceId: s.id,
      revision: (old?.revision ?? 0) + 1,
      importedAt,
      expiresAt,
    }
    if (old && impact) {
      if (impact.invalidates) invalidate(w, new Set([id]))
      else {
        if (old.classification && old.language === row.language) e.classification = old.classification
        noteEvidenceChange(w, e, impact.fields)
      }
      seen.delete(fingerprint(old))
      if (old.externalId) ext.delete(old.externalId)
      run.updated++
    } else run.accepted++
    touched.add(id)
    records.set(id, e)
    seen.set(hash, id)
    if (e.externalId) ext.set(e.externalId, id)
  }
  if (s.provider === 'manual' && touched.size) {
    const market = { country: w.product.country, matched: 0, other: 0, unknown: 0 }
    for (const id of touched) {
      const record = records.get(id)
      if (record)
        market[!record.country ? 'unknown' : record.country === market.country ? 'matched' : 'other']++
    }
    run.market = market
  }
  w.evidence = [...records.values()].sort((a, b) => b.date.localeCompare(a.date))
  if (run.errors.length)
    run.status = run.accepted + run.updated + run.deleted + run.duplicates ? 'partial' : 'failed'
  if (run.status === 'success') {
    s.lastSuccess = run.at
    s.since ??= run.at
    delete s.lastError
  } else if (s.provider !== 'manual') {
    s.lastError = 'Some records were skipped. Check the latest run.'
    delete s.since
  }
  recordRun(w, run)
  return run
}
function recordRun(w: State, r: Run) {
  w.runs = [{ ...r, errors: r.errors.slice(0, 10) }, ...w.runs].slice(0, 40)
}
export async function synchronize(w: State, s: Source) {
  expect(s.provider !== 'manual' && s.enabled && s.expires >= date(), 'This feed is inactive.')
  expect(approvedConfig(w, s), 'Check this feed’s environment settings and workspace binding.')
  const at = iso()
  try {
    const result = await scan(
      s,
      w.cursors[s.id],
      w.evidence.filter((e) => e.sourceId === s.id && e.externalId).map((e) => e.externalId!),
    )
    if (s.lastSuccess && Date.now() - Date.parse(s.lastSuccess) > 2 * day) delete s.since
    const run = ingest(w, s, result.rows, result.errors, result.deletedIds)
    if (result.cursor && run.status === 'success') w.cursors[s.id] = result.cursor
    return run
  } catch (e) {
    delete s.since
    s.lastError = e instanceof SourceError ? e.message : 'Feed unavailable. Check access and retry.'
    const run: Run = {
      id: randomUUID(),
      at,
      status: 'failed',
      sourceId: s.id,
      accepted: 0,
      updated: 0,
      deleted: 0,
      duplicates: 0,
      errors: [s.lastError],
    }
    recordRun(w, run)
    return run
  }
}
const sentence = z.string().trim().max(1200).default('')
export const identifier = z.string().min(1).max(128)
export const name = z.string().trim().min(1).max(70)
const optionalDate = z.union([z.iso.date(), z.literal('')]).default('')
const decisionInput = z.object({
  actionTaken: z.enum(['test', 'interview', 'watch', 'dismiss', 'hold']),
  owner: z.string().trim().max(70).default(''),
  due: optionalDate,
  hypothesis: sentence,
  test: sentence,
  metric: sentence,
  baseline: sentence,
  guardrail: sentence,
  notes: sentence,
})
function decisionPlan(p: z.infer<typeof decisionInput>, f?: Finding) {
  const action = p.actionTaken
  const freeze = action === 'dismiss' || action === 'hold'
  if (freeze) expect(p.notes, 'Enter a reason for this decision.')
  else expect(p.owner && p.due, 'Choose an owner and due date.')
  if (action === 'watch') expect(p.test, 'Enter what you will monitor.')
  if (action === 'interview') expect(p.test, 'Enter who you will interview.')
  const experiment = action === 'test'
  const plan = {
    action,
    owner: freeze ? '' : p.owner,
    due: freeze ? '' : p.due,
    hypothesis: experiment ? p.hypothesis || f?.hypothesis || '' : '',
    test: freeze ? '' : p.test || f?.test || '',
    metric: experiment ? p.metric || f?.metric || '' : '',
    baseline: experiment ? p.baseline : '',
    guardrail: experiment ? p.guardrail || f?.guardrail || '' : '',
    notes: p.notes,
  }
  if (experiment)
    expect(plan.test && plan.metric && plan.hypothesis, 'Enter a hypothesis, plan and success metric.')
  return plan
}
function initialStatus(action: Decision['action']) {
  return action === 'dismiss' || action === 'hold' ? 'dismissed' : 'planned'
}
export function decide(w: State, raw: unknown, reviewer: string) {
  ensureBrief(w)
  const p = decisionInput.extend({ findingId: identifier }).parse(raw)
  const f = w.analysis!.findings.find((f) => f.id === p.findingId)
  expect(f, 'Finding unavailable.', 404)
  w.decisions.unshift({
    ...decisionPlan(p, f),
    id: randomUUID(),
    title: f.title,
    findingId: f.id,
    status: initialStatus(p.actionTaken),
    createdAt: iso(),
    evidenceIds: [...new Set([...f.evidenceIds, ...f.counterIds])],
    reviewer,
  })
  delete w.approved
}
function launchDate(raw: unknown) {
  const value = z.iso.date().parse(raw)
  expect(value <= date(), 'Launch date cannot be in the future.')
  return new Date(value).toISOString()
}
export function correctDecision(w: State, raw: unknown, by: string) {
  const p = decisionInput.extend({ id: identifier, shippedAt: optionalDate.optional() }).parse(raw)
  const index = w.decisions.findIndex((item) => item.id === p.id)
  const d = w.decisions[index]
  expect(d && d.status !== 'invalidated', 'Decision unavailable.', 404)
  const plan = decisionPlan(p)
  const { id, title, findingId, evidenceIds, evidenceChanges, corrections = [], ...previous } = d
  const sameAction = previous.action === plan.action
  const sameTest = sameAction && plan.action === 'test'
  let shippedAt = sameTest ? previous.shippedAt : undefined
  if (sameTest && shippedAt && p.shippedAt !== undefined && p.shippedAt !== shippedAt.slice(0, 10)) {
    shippedAt = p.shippedAt ? launchDate(p.shippedAt) : undefined
    expect(
      !shippedAt || !previous.reviews?.some((r) => r.date < shippedAt!),
      'The launch must be on or before the first outcome.',
    )
  }
  // Changing course or undoing a launch moves its results to history, never to the new plan.
  const keepResults = sameAction && (!sameTest || !!shippedAt)
  const next: DecisionRecord = {
    ...(keepResults ? previous : {}),
    ...plan,
    status: shippedAt ? previous.status : initialStatus(plan.action),
    shippedAt,
    createdAt: previous.createdAt,
    reviewer: previous.reviewer,
  }
  if (keepResults) {
    // Unchanged results remain on the active entry. Avoid copying them into each revision.
    delete previous.reviews
  }
  w.decisions[index] = {
    id,
    title,
    findingId,
    evidenceIds,
    evidenceChanges,
    ...next,
    corrections: [...corrections, { at: iso(), by, previous }],
  }
  delete w.approved
}
export function advance(w: State, p: Record<string, unknown>) {
  const d = w.decisions.find((item) => item.id === p.id)
  expect(d && d.status !== 'invalidated', 'Decision unavailable.', 404)
  if (p.action === 'ship') {
    expect(d.action === 'test' && d.status === 'planned', 'Only a planned test can be started.')
    d.shippedAt = launchDate(p.shippedAt ?? date())
    d.status = 'shipped'
    delete w.approved
    return
  }
  const checkin = p.action === 'checkin'
  if (checkin)
    expect(d.action === 'watch' || d.action === 'interview', 'Choose a watch or interview decision.')
  else
    expect(
      p.action === 'outcome' &&
        d.action === 'test' &&
        d.shippedAt &&
        (d.status === 'shipped' || d.status === 'reviewed'),
      'Start a test before recording results.',
    )
  const item = z
    .object({
      result: z.string().trim().min(1).max(1200),
      followUp: sentence,
      numerator: z.number().int().nonnegative().optional(),
      denominator: z.number().int().positive().optional(),
    })
    .parse(p)
  expect(
    item.numerator === undefined
      ? item.denominator === undefined
      : item.denominator && item.numerator <= item.denominator,
    'Provide valid counts for both fields.',
  )
  if (checkin) {
    const nextDue = optionalDate.parse(p.nextDue)
    expect(!nextDue || nextDue >= date(), 'Choose today or a later date for the next check-in.')
    d.due = nextDue
  } else expect(item.followUp, 'Enter a next step for this outcome.')
  d.reviews ??= []
  d.reviews.push({ date: iso(), ...item, ...(checkin && { nextDue: d.due }) })
  d.numerator = item.numerator
  d.denominator = item.denominator
  d.status = checkin && d.due ? 'planned' : 'reviewed'
  d.result = item.result
  d.followUp = item.followUp
  delete w.approved
}
export function markdown(w: State) {
  ensureBrief(w)
  expect(w.approved, 'Approve this brief before exporting.')
  const ok = new Set(
    w.sources
      .filter((s) => s.provider !== 'gnome' && s.exportAllowed && s.expires >= date())
      .map((s) => s.id),
  )
  expect(
    w.evidence.every((e) => ok.has(e.sourceId)),
    'At least one source is restricted to in-app use.',
    403,
  )
  const clean = (s: string) =>
    s
      .replace(/[\r\n]+/g, ' ')
      .replace(/[<>]/g, '')
      .replace(/([\\[\]*_`])/g, '\\$1')
  const a = w.analysis!
  const observations = new Map(a.observations.map((o) => [o.theme + '|' + o.evidenceId, o.excerpt]))
  const records = new Map(w.evidence.map((e) => [e.id, e]))
  const names = new Map(w.sources.map((s) => [s.id, clean(s.name)]))
  const shown = a.findings
  const references = new Map<string, number>()
  const readableDate = (value: string) =>
    new Date(value).toLocaleDateString('en-US', {
      timeZone: 'UTC',
      day: 'numeric',
      year: 'numeric',
      month: 'short',
    })
  const coverage = w.sources
    .filter((s) => s.enabled)
    .map(
      (s) =>
        clean(s.name) +
        (s.lastError ? ' (incomplete)' : !s.complete ? ' (selected records)' : ' (review feed)'),
    )
  const out = [
    '# ' + clean(w.product.name) + ' • Research brief',
    w.demo
      ? '**DEMO — fictional evidence. Not consumer research.**'
      : '**Private report. Respect source agreements.**',
    clean(w.product.question),
    'Focus market ' + w.product.country + ' · Decision due ' + w.product.due,
    'Reviewed by ' +
      clean(w.approved!.by) +
      ' on ' +
      readableDate(w.approved!.at) +
      ' · Revision ' +
      w.revision,
    clean(a.summary),
    ...(questionGap(w) ? ['**More evidence needed** — ' + clean(questionGap(w))] : []),
    'Sources in scope — ' + coverage.join(', ') + '. Selected records cannot establish a population rate.',
    'Showing ' +
      shown.length +
      ' of ' +
      a.findings.length +
      ' findings with selected evidence. Review all supporting records in the studio before acting.',
  ]
  for (const f of shown) {
    const decision = currentDecision(w, f)
    const relevant = inScope(w, f)
    out.push('## ' + (relevant ? '' : 'Other topic · ') + clean(f.theme), clean(f.summary))
    if (!relevant)
      out.push('Context only. This feedback does not answer the current question in this market.')
    if (decision) {
      out.push(
        '**Team decision — ' + decisionNames[decision.action] + '** · ' + clean(decision.reviewer),
        ...decisionSummary(decision).map(clean),
      )
      if (decision.action === 'test' && decision.metric)
        out.push('Measure — ' + clean(decision.metric), 'Also check — ' + clean(decision.guardrail))
      if (decision.evidenceChanges?.length)
        out.push('Supporting details changed. Recheck the decision against the latest evidence.')
    } else if (relevant) {
      out.push(
        'Suggested action — ' + f.recommendation + ' · ' + f.confidence + ' evidence strength',
        clean(f.title),
        'Possible explanation — ' + clean(f.hypothesis),
        'Suggested approach — ' + clean(f.test),
        'Measure — ' + clean(f.metric),
        'Also check — ' + clean(f.guardrail),
      )
    }
    const alert = f.trends.find((t) => t.alert)
    if (alert) {
      const stamp = (days: number) =>
        new Date(Date.parse(a.generatedAt) - days * day).toISOString().slice(0, 10)
      out.push(
        'Review share to investigate • ' +
          clean(alert.product) +
          ' · ' +
          names.get(alert.sourceId) +
          ' · ' +
          alert.country +
          ' · ' +
          alert.language +
          '\n\n- ' +
          stamp(28) +
          ' to ' +
          stamp(15) +
          ' UTC — ' +
          alert.prior +
          '/' +
          alert.totalPrior +
          '\n- ' +
          stamp(14) +
          ' to ' +
          stamp(1) +
          ' UTC — ' +
          alert.recent +
          '/' +
          alert.totalRecent +
          '\n\nThis change alone cannot establish a cause.',
      )
    }
    const support = f.evidenceIds.map((id) => records.get(id)!)
    const priority = [
      support.find((e) => e.kind === 'event' && e.country === w.product.country),
      support.find((e) => e.kind !== 'event' && e.product === w.product.name),
      support.find((e) => e.product !== w.product.name),
      ...support,
    ].filter((e): e is Evidence => !!e)
    for (const id of [...new Set(priority.map((e) => e.id))].slice(0, 3).concat(f.counterIds.slice(0, 2))) {
      const e = records.get(id)!
      const excerpt = observations.get(f.theme + '|' + id)
      expect(excerpt && e.text.includes(excerpt), 'Rebuild the brief before exporting.', 409)
      if (!references.has(id)) references.set(id, references.size + 1)
      out.push(
        '- ' +
          (f.counterIds.includes(id) ? 'Positive experience' : 'Evidence') +
          ' · ' +
          clean(e.product) +
          ' · ' +
          names.get(e.sourceId) +
          ' · ' +
          e.kind +
          ' · ' +
          (e.country || 'Market unknown') +
          ' · ' +
          e.date.slice(0, 10) +
          (e.version ? ' · v' + clean(e.version) : '') +
          ' · Source ' +
          references.get(id) +
          (e.kind === 'event' ? ' · ' + e.numerator + '/' + e.denominator : '') +
          ' — ' +
          clean(excerpt) +
          (e.url ? ' <' + e.url + '>' : ''),
      )
    }
  }
  out.push(
    '## References',
    'Analyzed with ' + clean(a.model) + ' on ' + readableDate(a.generatedAt) + '.',
    [...references]
      .map(([id, n]) => n + '. ' + clean(id) + ' · record revision ' + records.get(id)!.revision)
      .join('\n'),
  )
  return out.join('\n\n')
}
