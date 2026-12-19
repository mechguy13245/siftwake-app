// Synthetic English video editor feedback, authored independently of the rules.
// Each row has one intended topic and one unambiguous direction in the task brief.
// Keep these expectations fixed. Report misses and abstentions separately.
import { analyze, validateAnalysis } from '../lib/analysis'
import { example } from '../lib/server/example'

const cases = [
  [
    'Creative control',
    'positive',
    'I shortened the second shot and everything else stayed right where I put it.',
  ],
  ['Export & delivery', 'negative', 'The download gets to 99% and just sits there.'],
  ['Correction costs', 'negative', 'Fixing one word in the generated voiceover cost me another ten credits.'],
  ['Export & delivery', 'positive', 'My finished video saved straight to the camera roll on the first try.'],
  [
    'Creative control',
    'negative',
    'I picked the last clip to replace and it swapped out my opening shot too.',
  ],
  ['Correction costs', 'positive', 'I was happy to pay just one credit to regenerate the blurry bit.'],
  [
    'Creative control',
    'negative',
    "Undo rolled back the entire afternoon's work instead of just my last cut.",
  ],
  ['Correction costs', 'positive', 'They let me redo the AI narration for free until it got my name right.'],
  ['Export & delivery', 'negative', "The movie I saved plays as a black screen in every player I've tried."],
  ['Creative control', 'positive', 'Undo brought back the bit I cut out without touching the music.'],
  [
    'Correction costs',
    'negative',
    "By the third attempt to correct the AI lip sync I'd used up my allowance for the month.",
  ],
  ['Export & delivery', 'positive', 'The MP4 opened on the classroom projector without any fuss.'],
  [
    'Correction costs',
    'negative',
    'A second take on a five-second generated scene costs as much as making the whole video again.',
  ],
  [
    'Creative control',
    'positive',
    'Finally I can change the framing on a single clip and leave the others alone.',
  ],
  [
    'Export & delivery',
    'positive',
    'I downloaded the full wedding film over lunch and it played right through to the end.',
  ],
  [
    'Creative control',
    'negative',
    "Apparently there's no way to reverse a trim once you move to the next scene.",
  ],
  [
    'Export & delivery',
    'negative',
    'Every time I save the finished reel to my phone the last few seconds go missing.',
  ],
  ['Correction costs', 'positive', 'The small fee for fixing a generated transition was fair.'],
  ['Export & delivery', 'negative', "I tapped export twice and there's still nothing in my gallery."],
  [
    'Correction costs',
    'positive',
    'Even after four retries on the AI background I had most of my credits left.',
  ],
  ['Creative control', 'positive', 'Locking the intro kept it safe while I rearranged the interview clips.'],
  [
    'Correction costs',
    'negative',
    "I didn't expect to be billed each time I asked the generator to fix the same crooked title.",
  ],
  ['Export & delivery', 'positive', 'Saving a copy of the final cut to my laptop took all of a minute.'],
  [
    'Creative control',
    'negative',
    "I'd like to mute just the footage from the car ride but the switch silences every clip.",
  ],
]

const w = example('demo-vidlash')
const evidence = cases.map(([, , text], i) => ({
  ...w.evidence[0],
  id: String(i),
  kind: 'review' as const,
  text,
}))
const input = { ...w, evidence, now: new Date().toISOString() }
const analysis = await analyze(input)
validateAnalysis(input, analysis)
const check = cases.map(([theme, tone, text], i) => {
  const actual = analysis.observations.find((o) => o.evidenceId === String(i))
  if (!actual) throw new Error('Missing observation ' + i)
  return {
    text,
    theme,
    tone,
    topicMatch: actual.theme === theme,
    toneMatch: actual.sentiment === tone,
    predictedTheme: actual.theme,
    predictedTone: actual.sentiment,
  }
})
if (process.argv.includes('--details')) console.table(check.filter((r) => !r.topicMatch || !r.toneMatch))
console.log('Synthetic English video editor cases', check.length)
console.log('Primary topic matches', check.filter((r) => r.topicMatch).length)
console.log('Sentiment matches', check.filter((r) => r.toneMatch).length)
console.log('Neutral predictions', check.filter((r) => r.predictedTone === 'neutral').length)
console.log('Both match', check.filter((r) => r.topicMatch && r.toneMatch).length)
