// Authored fictional research prompts. No consumer reviews or customer data.
import type { Kind, Product, RecordInput, Source } from '../types'
import type { State } from './db'
export const day = 86400000
export const iso = (offset = 0) => new Date(Date.now() + offset * day).toISOString()
export const date = (offset = 0) => iso(offset).slice(0, 10)
export function blank(id: string, product: Product, demo = false): State {
  const manual: Source = {
    id: 'manual',
    configKey: '',
    name: demo ? 'Sample research' : 'Studio research',
    provider: 'manual',
    product: '',
    policy: demo ? 'Fictional examples' : 'Attested, first-party internal research only',
    retentionDays: 90,
    expires: date(365),
    complete: false,
    enabled: true,
    exportAllowed: demo,
  }
  return {
    id,
    product,
    demo,
    revision: 1,
    evidence: [],
    decisions: [],
    sources: [manual],
    configStatus: {},
    runs: [],
    cursors: {},
  }
}
const watch = [
  ['Captions', 'Correct an AI edit without losing good cuts', 'https://www.captions.ai/'],
  ['invideo', 'Predict the cost of regenerating a scene', 'https://invideo.io/'],
  ['VEED', 'Understand export requirements', 'https://www.veed.io/'],
  ['OpusClip', 'Trim a highlight and keep the original clip', 'https://www.opus.pro/'],
  ['BIGVU', 'Correct captions before publishing', 'https://bigvu.tv/'],
]
export function vidlash(): Product {
  return {
    name: 'VidLash',
    country: 'US',
    question: 'What stops a creator from finishing their first revision?',
    due: date(7),
    options: 'Preview correction costs, improve first drafts, or keep the current editor.',
    competitors: watch.map(([name, job, url]) => ({ name, job, url })),
  }
}
type Line = [string, Kind, string, number?, number?]
const creator: Line[] = [
  [
    'VidLash',
    'interview',
    'I want to fix the narration but I am afraid I will spend all my credits on retries.',
  ],
  ['Captions', 'review', 'I love the automatic cuts. A one-tap edit saves me an hour every week.', 5],
  [
    'invideo',
    'review',
    'I paid again to fix a mistake in the generated voice. I wish I knew how many credits a correction costs.',
    2,
  ],
  [
    'VidLash',
    'event',
    'Creators abandoned a revision after seeing the credit cost for the first time.',
    7,
    19,
  ],
  ['VEED', 'review', 'The export failed after a long wait. I lost my entire lesson.', 1],
  ['OpusClip', 'social', 'I only wanted to trim a single clip but it changed my whole story.'],
  ['VidLash', 'interview', 'I had to redo the whole video to change one scene. I need an undo button.'],
  [
    'BIGVU',
    'review',
    'The captions have typos and mispronounced names. I had to correct each one by hand.',
    2,
  ],
  ['Captions', 'social', 'Credits disappeared after a failed correction. I stopped editing.'],
  [
    'VidLash',
    'support',
    'I was charged again for changing a single sentence and could not tell what the next retry would cost.',
  ],
  ['invideo', 'review', 'A clear credit balance made it easy to plan my next generation.', 5],
  ['VidLash', 'survey', 'The voice got the facts wrong. I checked every scene before presenting it.'],
  ['VEED', 'review', 'I could not export my first video without a paid upgrade. The plan was unclear.', 2],
  ['OpusClip', 'review', 'I love how fast it finds the best part of my recording.', 5],
  [
    'VidLash',
    'interview',
    'I left the edit screen because I was unsure whether the next redo would use more credits.',
  ],
  [
    'Captions',
    'review',
    'I cancelled my subscription because I ran out of credits correcting the AI mistakes.',
    1,
  ],
  ['invideo', 'social', 'I want to see exactly how many credits a retry costs before it runs.'],
  ['VidLash', 'survey', 'I love being able to restore the previous version after a change.'],
  ['BIGVU', 'review', 'The subtitles are accurate and I can publish without checking each word.', 5],
  ['VEED', 'review', 'My export got stuck at the very end and never finished.', 1],
  [
    'VidLash',
    'interview',
    'I would pay for predictable credits, but I worry that every small fix costs as much as a new video.',
  ],
  ['Captions', 'review', 'I could not undo a cut. I only wanted to shorten one scene.', 2],
  [
    'OpusClip',
    'review',
    'The transcript had spelling errors and incorrect names in my classroom examples.',
    3,
  ],
  [
    'VidLash',
    'interview',
    'The remaining credit balance after a redo was clear. I loved being able to plan ahead.',
  ],
  ['invideo', 'review', 'A single retry cost more credits than I expected. I switched to manual editing.', 2],
  ['VidLash', 'support', 'My export failed twice. I waited five minutes before starting over.'],
  ['BIGVU', 'social', 'I liked the captions but the voice made pronunciation errors with technical terms.'],
  ['Captions', 'review', 'The captions are excellent, but I cannot change the length of one scene.', 3],
  ['invideo', 'review', 'The voice said the wrong answer even though the script was correct.', 2],
  ['VidLash', 'survey', 'I lost some edits after a retry. I need a way to revert to the first version.'],
  ['VEED', 'social', 'I saved the finished video quickly and the download worked perfectly.'],
  ['VidLash', 'interview', 'I could not find the download on my phone. I tried exporting three times.'],
  ['OpusClip', 'review', 'It is easy to trim a clip manually, and my original recording stays unchanged.', 5],
  ['BIGVU', 'review', 'I could not tell which features were included after the free trial.', 2],
  ['Captions', 'review', 'Expensive for a small channel. I requested a refund after the trial ended.', 1],
  ['VidLash', 'interview', 'I want to preview the edit before spending another credit.'],
]
const travel: Line[] = [
  [
    'Gateleaf',
    'interview',
    'When the flight changed, I had to check our hotel dates and insurance all over again.',
  ],
  ['Gateleaf', 'survey', 'I could not tell who was missing documents on our family checklist.'],
  [
    'Atlys',
    'review',
    'After rescheduling, my arrival date no longer matched the application. I had to start over.',
    2,
  ],
  ['Gateleaf', 'interview', 'I missed a hotel night when moving our flight one day earlier.'],
  ['Veeza AI', 'interview', 'I need to see which travel documents changed when my booking moved.'],
  ['Gateleaf', 'interview', 'I love that the flight dates match the hotel automatically.'],
  ['Gateleaf', 'survey', 'I was frustrated when I had to upload the same proof twice.'],
  ['Atlys', 'review', 'The document checklist made it easy to see what was missing.', 5],
]
export function example(id: string) {
  const first = id === 'demo-vidlash'
  const w = blank(
    id,
    first
      ? vidlash()
      : {
          name: 'Gateleaf',
          country: 'IN',
          due: date(14),
          options: 'Compare a change checker to a static checklist.',
          question: 'Do group organizers need a travel date change checker?',
          competitors: [
            { name: 'Atlys', job: 'Prepare a complete group application' },
            { name: 'Veeza AI', job: 'Keep documents aligned with the booking' },
          ],
        },
    true,
  )
  const importedAt = iso()
  w.evidence = (first ? creator : travel).map(([product, kind, text, n, d], i) => {
    const row: RecordInput = {
      product,
      kind,
      text,
      date: iso(-0.08 - Math.pow(i, 1.23) * 0.32),
      language: 'en',
      country: w.product.country,
      ...(d ? { numerator: n, denominator: d } : { rating: n }),
    }
    return { ...row, id: id + '-' + i, sourceId: 'manual', revision: 1, importedAt, expiresAt: iso(90) }
  })
  if (first) {
    w.evidence.push({
      id: 'demo-vidlash-release',
      kind: 'release',
      sourceId: 'manual',
      revision: 1,
      importedAt,
      expiresAt: iso(90),
      date: iso(-16),
      product: 'Captions',
      version: 'sample-2',
      country: 'US',
      language: 'en',
      text: 'Fictional release for practice. The editor displays remaining credits after a correction.',
    })
    w.evidence.sort((a, b) => b.date.localeCompare(a.date))
  }
  return w
}
