import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyze } from '../lib/analysis'
import { checkpoints } from '../lib/checkpoints'
import { evidenceImpact } from '../lib/decisions'
import { blank, date, iso, vidlash } from '../lib/server/example'
import { advance, correctDecision, decide, ingest, purge, remove } from '../lib/server/research'
import type { RecordInput } from '../lib/types'

const row: RecordInput = {
  text: 'I lost all my credits when I corrected a mistake in the narration.',
  kind: 'interview',
  product: 'VidLash',
  language: 'en',
  country: 'US',
  date: date(-2),
}
const reviewer = 'Researcher'
const watch = {
  actionTaken: 'watch',
  test: 'Track credit complaints every Friday.',
  owner: 'Meera',
  due: date(4),
  notes: 'Limited reports so far.',
}
const experiment = {
  ...watch,
  actionTaken: 'test',
  test: 'Compare the two previews.',
  hypothesis: 'An estimate might help.',
  metric: 'Corrections completed',
}
async function fixture() {
  const w = blank('decision-tests', vidlash())
  ingest(w, w.sources[0], [row])
  w.analysis = await analyze({ ...w, now: iso() })
  const findingId = w.analysis.findings[0].id
  return { w, findingId }
}

test('watch and interview plans reject launches and accept check-ins without test metrics', async () => {
  const { w, findingId } = await fixture()
  for (const actionTaken of ['watch', 'interview']) {
    const request = { ...watch, findingId, actionTaken }
    assert.throws(() => decide(w, { ...request, test: ' ' }, reviewer), /monitor|interview/)
    w.approved = { by: reviewer, at: iso() }
    decide(w, { ...request, metric: 'test metric', guardrail: 'test precaution' }, reviewer)
    assert.equal(w.approved, undefined)
    const d = w.decisions[0]
    assert.equal(d.hypothesis + d.guardrail + d.metric, '')
    assert.throws(() => advance(w, { id: d.id, action: 'ship' }), /planned test/)
    assert.throws(() => advance(w, { id: d.id, action: 'outcome' }), /Start a test/)
    const entry = { id: d.id, action: 'checkin', result: 'Four mentioned cost.' }
    assert.throws(() => advance(w, { ...entry, numerator: 5, denominator: 3 }), /counts/)
    assert.throws(() => advance(w, { ...entry, nextDue: date(-1) }), /later date/)
    w.approved = { by: reviewer, at: iso() }
    advance(w, { ...entry, nextDue: date(6), numerator: 4, denominator: 8 })
    assert.equal(w.approved, undefined)
    assert.equal(d.due, date(6))
    assert.equal(d.status, 'planned')
    assert.equal(d.result, entry.result)
    assert.equal(d.reviews?.[0].nextDue, d.due)
    assert.equal(d.shippedAt, undefined)
    assert.deepEqual(checkpoints(d), [])
    assert.deepEqual(checkpoints({ ...d, shippedAt: iso(-7), status: 'shipped' }), [])
    advance(w, { ...entry, result: 'No additional reports.' })
    assert.equal(d.reviews?.length, 2)
    assert.equal(d.numerator, undefined)
    assert.equal(d.status, 'reviewed')
    assert.equal(d.due, '')
  }
})

test('launch corrections move follow-ups and archive old results when a shipment is undone', async () => {
  const { w, findingId } = await fixture()
  decide(w, { ...experiment, findingId }, reviewer)
  const id = w.decisions[0].id
  const ship = { id, action: 'ship' }
  assert.throws(() => advance(w, { ...ship, shippedAt: date(1) }), /future/)
  assert.throws(() => advance(w, { ...ship, shippedAt: '2026-02-30' }))
  assert.throws(() => advance(w, { id, action: 'checkin' }), /watch or interview/)
  w.approved = { by: reviewer, at: iso() }
  advance(w, { ...ship, shippedAt: date(-8) })
  assert.equal(w.approved, undefined)
  assert.equal(checkpoints(w.decisions[0])[0].due, true)
  advance(w, { id, action: 'outcome', result: 'First week', followUp: 'Check again' })
  assert.equal(checkpoints(w.decisions[0])[0].done, true)
  w.approved = { by: reviewer, at: iso() }
  const change = { id, ...experiment }
  assert.throws(() => correctDecision(w, { ...change, shippedAt: date(1) }, reviewer), /future/)
  correctDecision(w, { ...change, shippedAt: date(-2) }, 'Owner')
  assert.equal(w.approved, undefined)
  assert.equal(checkpoints(w.decisions[0])[0].done, false)
  assert.equal(w.decisions[0].reviews?.length, 1)
  assert.equal(w.decisions[0].corrections?.[0].previous.shippedAt?.slice(0, 10), date(-8))
  correctDecision(w, { ...change, shippedAt: '' }, reviewer)
  const d = w.decisions[0]
  assert.equal(d.status, 'planned')
  assert.equal(d.shippedAt, undefined)
  assert.equal(d.reviews, undefined)
  assert.equal(d.result, undefined)
  assert.equal(d.corrections?.[1].previous.reviews?.[0].result, 'First week')
})

test('metadata edits keep the title, reason and outcome, then removal clears all linked revisions', async () => {
  const { w, findingId } = await fixture()
  decide(w, { ...watch, findingId }, reviewer)
  const { id, title } = w.decisions[0]
  advance(w, { id, action: 'checkin', result: 'Four reports this month.', nextDue: date(7) })
  correctDecision(w, { ...watch, id, notes: 'Wait for more evidence.' }, 'Owner')
  const revised = { ...row, version: '1.0.1' }
  const before = w.evidence[0]
  assert.deepEqual(evidenceImpact(before, revised), { fields: ['App version'], invalidates: false })
  w.approved = { by: reviewer, at: iso() }
  ingest(w, w.sources[0], [revised], [], [], before.id)
  assert.equal(w.approved, undefined)
  assert.equal(w.analysis, undefined)
  assert.equal(w.evidence[0].expiresAt, before.expiresAt)
  const d = w.decisions[0]
  assert.equal(d.title, title)
  assert.equal(d.notes, 'Wait for more evidence.')
  assert.equal(d.result, 'Four reports this month.')
  assert.deepEqual(d.evidenceChanges?.[0].fields, ['App version'])
  assert.equal(d.evidenceChanges?.[0].revision, 2)
  assert.equal(d.evidenceChanges?.[0].evidenceId, before.id)
  assert.equal(d.corrections?.[0].previous.notes, watch.notes)
  assert.equal(d.corrections?.[0].by, 'Owner')
  correctDecision(w, { id, actionTaken: 'dismiss', notes: 'Already resolved.' }, reviewer)
  assert.equal(w.decisions[0].result, undefined)
  assert.equal(w.decisions[0].corrections?.[1].previous.reviews?.[0].result, 'Four reports this month.')
  for (const method of ['replace', 'expire', 'delete']) {
    const copy = structuredClone(w)
    if (method === 'replace')
      ingest(copy, copy.sources[0], [{ ...row, text: 'Edited feedback.' }], [], [], before.id)
    else if (method === 'expire') {
      copy.evidence[0].expiresAt = iso(-1)
      purge(copy)
    } else remove(copy, new Set([before.id]))
    const invalid = copy.decisions[0]
    assert.equal(invalid.status, 'invalidated')
    assert.equal(invalid.corrections, undefined)
    assert.equal(invalid.evidenceChanges, undefined)
    assert.doesNotMatch(JSON.stringify(invalid), /Meera|Friday|Limited reports|Already resolved|Four reports/)
    assert.throws(() => correctDecision(copy, { ...watch, id }, reviewer), /unavailable/)
    assert.throws(() => advance(copy, { id, action: 'checkin', result: 'No' }), /unavailable/)
  }
})
