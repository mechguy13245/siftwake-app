import { topics } from './ai/topics'
import type { Evidence, Finding, Product } from './types'

// A conservative relevance check, independent of the popularity of each finding.
// A specific question takes precedence over potentially stale comparison options.
const extraCues = new Map<string, RegExp>([
  ['Correction costs', /\b(?:revisions?|correct(?:ing|ions?)?|retries|retry|edit costs?|regenerat\w*)\b/i],
  ['Creative control', /\b(?:revisions?|editing|edits?|editor)\b/i],
  [
    'Account access',
    /\b(?:reset(?:ting)?|signing in|logging in|one.time code|account recovery|passcodes?|passkeys?)\b/i,
  ],
  ['Export & delivery', /\b(?:delivery|delivering|saved? (?:a |the )?(?:video|file|project))\b/i],
  ['Travel date changes', /\b(?:travel|trips?|bookings?)\b/i],
])
function namedTopics(text: string) {
  return topics
    .filter(
      (t) =>
        (t.cue.test(text) && (!t.requires || t.requires.test(text))) ||
        extraCues.get(t.theme)?.test(text) ||
        text.toLowerCase().includes(t.theme.toLowerCase()),
    )
    .map((t) => t.theme)
}
const common = new Set(
  'the and but for can any are who has may into will out how what which where when why should could would have does did our theirs their them they this that these those with from about more need needs want make most next doing over user users people customer customers creator creators team teams experience product app first start starting finish finishing complete completion task tasks change changing improve improving fix solve test build problems problem issue issues friction feedback biggest main common find better help focus work stops stopping prevent prevents blocks blocking abandon leave choose keep consider explore compare current reduce increase flow process using use release support prioritize prioritise update tackle best backlog decision feature features priorities opportunity opportunities ideas'.split(
    ' ',
  ),
)
const words = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((w) => !common.has(w))
export function matchQuestion(p: Product, findings: Finding[], rows: Evidence[]) {
  const question = namedTopics(p.question)
  const terms = words(p.question).filter((w) => !words(p.name).includes(w))
  const themes = question.length ? question : !terms.length ? namedTopics(p.options) : []
  const criteria = !question.length && !terms.length && !themes.length ? words(p.options) : terms
  const local = new Map(
    rows
      .filter((e) => e.country === p.country && e.kind !== 'event' && e.kind !== 'release')
      .map((e) => [e.id, e]),
  )
  const matches = new Set<string>()
  const ids: string[] = []
  for (const f of findings) {
    if (themes.length && !themes.includes(f.theme)) continue
    const selected = [...f.evidenceIds, ...f.counterIds].filter((id) => {
      const row = local.get(id)
      if (!row) return false
      if (themes.length || !criteria.length) return true
      const terms = new Set(words(row.text + ' ' + f.theme))
      return criteria.some((t) => terms.has(t))
    })
    if (selected.length) ids.push(f.id)
    for (const id of selected) matches.add(id)
  }
  return { ids, count: matches.size, themes, marketCount: local.size }
}
