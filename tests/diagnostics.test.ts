import { test } from 'node:test'
import assert from 'node:assert/strict'
import { example, iso } from '../lib/server/example'
import { refresh } from '../lib/server/research'
import { diagnostics, recordRun, quality } from '../lib/server/diagnostics'

for (const name of Object.keys(process.env)) if (/^(HELION_|MASTRA_)/.test(name)) delete process.env[name]

test('trace history retains only bounded numeric measurements and opaque random IDs', async () => {
  const w = example('demo-vidlash')
  await refresh(w)
  const info = await diagnostics(w)
  assert.equal(info.history, 'workspace')
  assert.equal(info.mastra, false)
  const run = info.runs[0]
  assert.equal(run.exportState, 'local')
  assert.equal(run.validation, 1)
  assert.equal(run.citationCoverage, 1)
  assert.equal(run.records, w.evidence.length)
  assert.ok(run.classifiedShare > 0 && run.classifiedShare <= 1)
  assert.ok(run.counterpointShare > 0 && run.counterpointShare <= 1)
  assert.equal(run.findings, w.analysis!.findings.length)
  assert.doesNotMatch(JSON.stringify(run), /VidLash|invideo|credits|interview|Captions/i)
  const extra = { ...run, review: 'Do not store private text', workspace: 'Personal' }
  await recordRun(w, extra)
  assert.ok(!JSON.stringify(w.researchRuns).includes('private text'))
  for (let i = 0; i < 23; i++) await recordRun(w, { ...run, traceId: i.toString(16).padStart(32, '0') })
  assert.equal(w.researchRuns?.length, 20)
  w.researchRuns![0].at = iso(-31)
  assert.equal((await diagnostics(w)).runs.length, 19)
  assert.equal(quality({ ...w.analysis!, findings: [], observations: [] }).classifiedShare, 0)
  await assert.rejects(recordRun(w, { ...run, citationCoverage: 2 }))
})

test('Supabase unavailability never blocks a valid analysis and a missing cloud key makes no exports', async () => {
  process.env.HELION_METRICS_URL = 'invalid'
  const w = example('demo-gateleaf')
  await refresh(w)
  assert.ok(w.analysis)
  const info = await diagnostics(w)
  assert.equal(info.history, 'workspace')
  assert.equal(info.runs[0].status, 'ok')
  assert.equal(info.runs[0].exportState, 'local')
  assert.equal((await diagnostics({ ...w, researchRuns: [] })).history, 'unavailable')
  delete process.env.HELION_METRICS_URL
})
