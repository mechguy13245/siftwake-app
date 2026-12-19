import { strict as assert } from 'node:assert'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Synthetic data only, isolated from the running studio and credentials.
const folder = await mkdtemp(join(tmpdir(), 'helion-load-'))
Object.assign(process.env, {
  HELION_LOCAL: '1',
  HELION_DATA_DIR: folder,
  VERCEL: '',
  HELION_DATABASE_URL: '',
  HELION_STORAGE: '',
  HELION_OWNER_KEY: '',
})
const { db } = await import('../lib/server/db')
const { execute } = await import('../lib/server/studio')
const { date } = await import('../lib/server/example')
const user = { name: 'Load test', role: 'owner' as const, local: true }
const phrases = [
  'My export failed after I finished editing the entire video.',
  'I love the accurate captions on my tutorial.',
  'I requested a refund after paying to fix the voice.',
  'I had to restart because I could not sign in.',
  'The transcript contains a spelling mistake in my lesson.',
]
function batch(offset: number, count: number) {
  const lines = ['text,kind,product,country,language,date,externalId']
  for (let i = offset; i < offset + count; i++) {
    lines.push(
      [
        phrases[i % phrases.length] + ' Clip reference X' + i + '.',
        'review',
        'Fixture',
        'US',
        'en',
        date(-((i % 35) + 1)),
        'load-' + i,
      ].join(','),
    )
  }
  return lines.join('\n')
}
try {
  let w = (
    await execute(user, { action: 'create', name: 'Fixture', question: 'Which step failed?', country: 'US' })
  ).data.workspace
  const upload = (csv: string) =>
    execute(user, { action: 'csv', workspace: w.id, revision: w.revision, csv, consent: true })
  for (const offset of [0, 500, 1000]) {
    const start = performance.now()
    const result = await upload(batch(offset, 500))
    w = result.data.workspace
    assert.equal(result.run?.accepted, 500)
    assert.equal(w.evidence.length, offset + 500)
    assert.ok(w.analysis?.findings.length)
    assert.equal(new Set(w.analysis.observations.map((o) => o.evidenceId)).size, w.evidence.length)
    console.log(
      w.evidence.length,
      'records in',
      Math.round(performance.now() - start),
      'ms',
      '·',
      Buffer.byteLength(JSON.stringify(result)),
      'response bytes',
    )
  }
  const replay = await upload(batch(1000, 500))
  assert.equal(replay.run?.duplicates, 500)
  w = replay.data.workspace
  const overflow = await upload(batch(1500, 1))
  assert.equal(overflow.run?.accepted, 0)
  assert.equal(overflow.run?.status, 'failed')
  assert.equal(overflow.data.workspace.evidence.length, 1500)
  console.log('500-row replay deduplicated and overflow safely rejected.')
} finally {
  await (await db()).close()
  await rm(folder, { recursive: true, force: true })
}
