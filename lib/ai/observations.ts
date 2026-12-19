import type { Evidence, Observation } from '../types'
import { embed } from './model'
import { topics } from './topics'

import { excluded, manualThemes, unclassified, unknown } from '../classification'

const positive =
  /\b(?:lov(?:e|ed)|enjoy\w*|like[ds]|excellent|amazing|wonderful|great|accurate|reliable|perfect\w*|easy|easier|simple|intuitive|useful|saved? (?:me |us )?(?:time|an? |\d+)|quick\w*|smooth\w*|fast\w*|helpful|helped|work(?:s|ed)|resolved|made it easy|happy|clear|nice|convenient|impressive|recommend|affordable|fair price|successful\w*|finally|no (?:more )?(?:errors|problems|issues|bugs)|(?:didn't|did not|never) crash\w*|not (?:bad|slow|expensive))\b/i
const negative =
  /\b(?:can ?not|could not|did not|would not|is not|does not|do not|was not|unable|not (?:good|great|easy|reliable|useful|helpful|worth|intuitive|clear|working|enough)|never|no longer|no response|no way|too (?:long|much|many|hard)|stopped|charged (?:again|twice)|paid again|spent all|abandon\w*|missed|lost|disappear\w*|expensive|overpriced|unfair|unusable|unsure|unclear|frustrat\w*|disappoint\w*|annoy\w*|poor|terrible|hate|bad|afraid|worr\w*|confus\w*|complicated|difficult|error\w*|mistakes?|typos?|mispronounc\w*|wrong|missing|incorrect|inaccurate|mislead\w*|stuck|tedious|slow\w*|bugs?|broken|crash\w*|freez\w*|froze|hangs|fail\w*|doesn't|can't|couldn't|won't|isn't|wasn't|didn't|don't|locked out|cancell?ed|refund|ran out|ran through|burned through|took forever|had to|more \w+ than I expected|changed my (?:entire|whole))\b/i
const goal =
  /\b(?:(?:i|we)(?:'d)? (?:only )?(?:want\w*|need\w*|wish\w*|expect\w*|would (?:like|pay)|hope\w*|tried|am trying)|please (?:add|make|allow|let)|i\s*(?:would|'d) rather|i was (?:trying|hoping))\b/i
const action =
  /\b(?:i|we) (?:just |already |actually |finally )?(?:cancell?ed|uninstalled|switched|left|stopped|abandoned|quit|paid|bought|renewed|downloaded|requested (?:a |my )?refund|deleted|subscribed|moved (?:over )?to|gave up|upgraded|exported|chose)\b/i
const workaround =
  /\b(?:instead|workaround|by hand|manually|outside the app|switched to|using (?:a |another )?spreadsheet|had to (?:re\w*|copy|start over|check|use))\b/i
const normalized = (text: string) => text.replace(/[’‘]/g, "'")
// Some accounts describe a concrete outcome without evaluative adjectives.
// Keep these signals local to a clause. Preserve ambiguity around requests,
// negations and hypothetical outcomes instead of treating them as incidents.
function taskOutcome(text: string) {
  if (
    /\b(?:if|unless|wish|might|would|could|should|please|imagine|suppose|not|never|without)\b|n't\b|[?“”"]/i.test(
      text,
    )
  )
    return
  if (
    /\bno (?:more )?(?:extra|unexpected|surprise|additional|hidden) (?:fees?|charges?|costs?)\b/i.test(text)
  )
    return 'positive'
  if (/\bno\b/i.test(text)) return
  const creditLoss =
    /\b(?:credits?|tokens?|balance)\b.{0,38}\b(?:vanished|wasted|drained|gone)\b|\b(?:ate|eats|waste[ds]?|burns?|drains?|swallowed)\b.{0,24}\b(?:credits?|tokens?|balance)\b/i
  const lostWork =
    /\b(?:wiped|erased|overwrote|ruined|scrambled|destroyed)\b.{0,32}\b(?:edit|track|project|clip|scene|footage|timeline|progress|work|draft|change)s?\b|\b(?:timeline|footage|edits?)\b.{0,15}\b(?:scrambled|wiped|overwritten|gone)\b/i
  const unusable =
    /\b(?:(?:movie|video|file|mp4|download|export)\b.{0,24}\b(?:zero|0) bytes?|corrupt(?:ed)? (?:file|video|download|movie)|(?:video|file|mp4|movie) (?:is |was )?(?:corrupt(?:ed)?|unplayable|empty)|(?:export|download|render)\w*.{0,48}(?:stalls?|hangs?|stops? at|sits? there|stays? at))\b/i
  if (creditLoss.test(text) || lostWork.test(text) || unusable.test(text)) return 'negative'
  if (
    /\b(?:undo|restore)\b.{0,25}\b(?:brought .{0,30}back|restored (?:my|the)|recovered (?:my|the))\b|\b(?:saved|opened|played|finished|completed|exported|downloaded|restored)\b.{0,32}\b(?:on (?:my |the )?first (?:try|attempt)|as (?:intended|expected|promised))\b/i.test(
      text,
    )
  )
    return 'positive'
}

function polarity(s: string) {
  const clean = normalized(s)
  const outcome = taskOutcome(clean)
  const good =
    outcome === 'positive' ||
    /\bno (?:more )?(?:bugs?|errors?|crashes|slowdowns?|issues?|problems?)\b/i.test(clean) ||
    positive.test(
      clean.replace(
        /\b(?:(?:not|never|no|wasn't|isn't|don't|doesn't|didn't) (?:very |that |so )?|too )(?!(?:bad|slow|expensive|issues|crash\w*)\b)\w+/gi,
        '',
      ),
    )
  const bad =
    outcome === 'negative' ||
    negative.test(
      clean
        .replace(/(?:show(?:s|ed)?|see|tell) (?:me )?what (?:was|is) missing/gi, '')
        .replace(
          /\b(?:no (?:more )?(?:errors?|problems?|issues?|bugs?|crashes|slowdowns?)|not (?:bad|slow|expensive)|(?:never|didn't|did not|doesn't|does not) (?:crash\w*|fail\w*|freeze|cancel\w*|uninstall\w*|request (?:a )?refund))\b/gi,
          '',
        ),
    )
  return { good, bad }
}

// Every exposed field is a direct source span. We never extract an action
// from a future intention or label a competitor quote as observed behavior.
function parts(text: string) {
  return text
    .split(/(?<=[.!?])\s+|\n+|\s+(?:but|however|yet)\s+/i)
    .map((x) => x.trim().replace(/,$/, '').slice(0, 260).trim())
    .filter(Boolean)
}
export function observe(row: Evidence, theme: string, excerpt: string, single: boolean): Observation {
  const obs: Observation = { evidenceId: row.id, theme, excerpt, sentiment: 'review' }
  if (theme === unclassified || theme === unknown || excluded(row)) return obs
  obs.sentiment = 'neutral'
  if (row.kind === 'release') return obs
  const spans = single ? parts(row.text) : [excerpt]
  for (const span of spans) {
    const { good, bad } = polarity(span)
    if (bad) obs.barrier ??= span
    if (row.kind === 'event') continue
    if (good) obs.benefit ??= span
    const text = normalized(span)
    if (goal.test(text)) obs.goal ??= span
    if (/\b(?:if|unless|wish|said|quote[ds]?|might|would|could|plan to|going to)\b|["“”]/i.test(text))
      continue
    if (action.test(text)) obs.action ??= span
    if (workaround.test(text)) obs.workaround ??= span
  }
  const pos = !!obs.benefit || (single && row.kind === 'review' && !obs.barrier && (row.rating ?? 0) >= 4)
  const neg = !!obs.barrier || (single && row.kind === 'review' && !obs.benefit && (row.rating ?? 5) <= 2)
  obs.sentiment = pos && neg ? 'mixed' : pos ? 'positive' : neg ? 'negative' : 'neutral'
  return obs
}
const dot = (a: number[], b: number[]) => {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * b[i]
  return s
}
async function references() {
  const vectors = await embed(topics.flatMap((t) => t.anchors))
  let index = 0
  return topics.map((t) => ({ ...t, vectors: t.anchors.map(() => vectors[index++]) }))
}
let anchors: ReturnType<typeof references> | undefined
type Reference = Awaited<ReturnType<typeof references>>[number]
type Match = { theme: string; excerpt: string; score: number }
function rank(text: string, vec: number[], refs: Reference[]) {
  const matches: Match[] = []
  for (const t of refs) {
    if (t.requires && !t.requires.test(text)) continue
    const similarity = Math.max(...t.vectors.map((a) => dot(a, vec)))
    const cue = t.cue.test(text)
    if (similarity < (cue ? 0.12 : 0.405)) continue
    matches.push({ theme: t.theme, excerpt: text, score: similarity + (cue ? 0.23 : 0) })
  }
  return matches.sort((a, b) => b.score - a.score)[0]
}
export function sections(row: Evidence) {
  if (excluded(row)) return []
  const spans = parts(row.text)
  // Keep related context together for short reports. Split contrastive
  // clauses and longer reports so that praise need not cancel another issue.
  if (
    row.text.length <= 260 &&
    !/\s+(?:but|however|yet)\s+/i.test(row.text) &&
    topics.filter((t) => t.cue.test(row.text)).length <= 1
  )
    return [row.text]
  return spans.slice(0, 4)
}

// A manual assignment must match the stored review and cite the original text.
// Do not infer goals, actions or barriers from a language the model cannot read.
export function manualObservation(row: Evidence): Observation {
  const label = row.classification
  if (
    !label ||
    !manualThemes(row).includes(label.theme) ||
    !['negative', 'mixed', 'neutral', 'positive'].includes(label.sentiment)
  )
    throw new Error('Invalid manual classification.')
  return {
    evidenceId: row.id,
    theme: label.theme,
    sentiment: label.sentiment,
    excerpt: row.text.slice(0, 260),
  }
}

export async function identify(rows: Evidence[], fixedTopicsOnly = new Set<string>()) {
  if (rows.every((r) => r.classification)) return rows.map(manualObservation)
  // Cache only static examples. Never retain customer vectors across runs.
  const refs = await (anchors ??= references().catch((err) => {
    anchors = undefined
    throw err
  }))
  const segments = rows.map((row) => (row.classification ? [] : sections(row)))
  const text = [...new Set(segments.flat())]
  const output = await embed(text)
  const vec = new Map(text.map((key, i) => [key, output[i]]))
  const unmatched: { index: number; vector: number[]; phrase: string }[] = []
  const observations: Observation[] = []
  rows.forEach((row, i) => {
    if (row.classification) {
      observations.push(manualObservation(row))
      return
    }
    const matches = segments[i]
      .flatMap((s) => rank(s, vec.get(s)!, refs) ?? [])
      .sort((a, b) => b.score - a.score)
    const best = matches[0]
    if (!best) {
      const phrase = segments[i][0]
      // Open forum posts can repeat usernames or expletives. Never promote an
      // arbitrary shared word from those feeds into a research headline.
      if (phrase && !fixedTopicsOnly.has(row.sourceId))
        unmatched.push({ index: observations.length, vector: vec.get(phrase)!, phrase })
      observations.push(
        observe(row, excluded(row) ? unclassified : unknown, phrase || row.text.slice(0, 260), true),
      )
      return
    }
    const other = matches.find((m) => m.theme !== best.theme && m.score >= 0.5)
    observations.push(observe(row, best.theme, best.excerpt, !other))
    if (other) observations.push(observe(row, other.theme, other.excerpt, false))
  })
  // Discover recurring out-of-vocabulary issues without inventing a product
  // diagnosis. A repeated source term labels only semantically close passages.
  const groups: { vector: number[]; indices: number[]; words: string[] }[] = []
  for (const rec of unmatched) {
    const words =
      rec.phrase
        .toLowerCase()
        .match(/\b[a-z]{5,24}\b/g)
        ?.filter(
          (w) =>
            ![
              'would',
              'their',
              'there',
              'about',
              'while',
              'after',
              'other',
              'where',
              'still',
              'never',
              'people',
              'using',
              'could',
              'every',
              'because',
              'sometimes',
              'again',
              'customer',
              'product',
              'please',
              'feedback',
              'cannot',
              'which',
              'should',
              'works',
              'these',
              'those',
              'really',
            ].includes(w),
        ) ?? []
    const similar = groups.find(
      (g) => g.words.some((w) => words.includes(w)) && dot(g.vector, rec.vector) > 0.56,
    )
    if (similar) {
      similar.indices.push(rec.index)
      similar.words = similar.words.filter((w) => words.includes(w))
    } else if (groups.length < 64 && words.length)
      groups.push({ vector: rec.vector, indices: [rec.index], words })
  }
  const byId = new Map(rows.map((row) => [row.id, row]))
  for (const g of groups)
    if (g.indices.length >= 2) {
      const term = g.words.sort((a, b) => b.length - a.length)[0]
      for (const i of g.indices) {
        const { evidenceId, excerpt } = observations[i]
        observations[i] = observe(byId.get(evidenceId)!, 'Related · ' + term, excerpt, true)
      }
    }
  return observations
}
