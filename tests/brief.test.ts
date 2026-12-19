import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from '../lib/analysis'
import { currentDecision, headline, questionGap, exportBlockers } from '../lib/brief'
import { decide, markdown, advance } from '../lib/server/research'
import { example, iso, date } from '../lib/server/example'

test('unrelated evidence cannot masquerade as a recommendation, even after approval and export', async () => {
  const w = example('demo-vidlash')
  w.product.question = 'Should we change the sign-in flow or fix the password reset email?'
  w.product.options = 'One-time code or password reset'
  w.analysis = await analyze({ ...w, now: iso() })
  assert.equal(w.analysis.focus?.count, 0)
  assert.match(questionGap(w), /reset email/)
  const f = w.analysis.findings.find((f) => f.theme === 'Export & delivery')!
  const reason = 'Only export failures. We are investigating access.'
  decide(w, { findingId: f.id, actionTaken: 'dismiss', notes: reason }, 'Researcher')
  w.approved = { by: 'Owner', at: iso() }
  const md = markdown(w)
  assert.match(md, /More evidence needed/)
  assert.match(md, /Team decision — Dismissed/)
  assert.ok(md.includes(reason))
  assert.doesNotMatch(md, /Suggested action|First test|Next step • test|format and permission/)
  assert.equal(headline(w), 'More evidence needed')
  w.sources[0].exportAllowed = false
  assert.equal(exportBlockers(w, date())[0].name, w.sources[0].name)
  assert.throws(() => markdown(w), /in-app/)
})
test('on-topic feedback leads, while a team choice supersedes any generated plan in the handoff', async () => {
  const w = example('demo-vidlash')
  w.product.question = 'Why does my export fail?'
  w.analysis = await analyze({ ...w, now: iso() })
  const f = w.analysis.findings[0]
  assert.equal(f.theme, 'Export & delivery')
  assert.match(f.test, /Reproduce/)
  assert.doesNotMatch(f.test, /permission/)
  assert.equal(questionGap(w), '')
  decide(
    w,
    { findingId: f.id, actionTaken: 'watch', owner: 'M', due: date(3), test: 'Check downloads on Friday.' },
    'Researcher',
  )
  const d = currentDecision(w, f)!
  advance(w, {
    id: d.id,
    action: 'checkin',
    result: 'We confirmed the issue.',
    followUp: 'Review again.',
    numerator: 4,
    denominator: 8,
    nextDue: date(4),
  })
  w.approved = { by: 'Owner', at: iso() }
  const md = markdown(w)
  assert.match(md, /Team decision — Watch/)
  assert.match(md, /4 of 8 · We confirmed/)
  assert.match(md, /Showing 6 of 6/)
  assert.match(md, /Check downloads on Friday/)
  assert.doesNotMatch(md, /First test|Reproduce the reported export/)
  assert.equal(headline(w), 'Watch · Export & delivery')
  w.decisions.unshift({ ...d, status: 'invalidated' })
  assert.equal(currentDecision(w, f), undefined)
})
