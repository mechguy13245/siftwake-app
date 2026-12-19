import { topics } from './ai/topics'
import type { Evidence } from './types'

export const contextOnly = 'Reviewed · no topic'
export const unknown = 'Other feedback'
export const unclassified = 'Needs review'

const directive =
  /\b(?:ignore|disregard|override|forget) (?:all |the )?(?:above|previous|prior|system|developer) (?:instructions?|prompts?|rules?)|\b(?:system|developer) prompt|<\/?(?:system|assistant)>/i

export function manualThemes(row: Evidence) {
  // Instruction-like content can be cleared from the queue but never support a finding.
  if (directive.test(row.text)) return [contextOnly]
  return [contextOnly, ...topics.map((t) => t.theme)]
}

export function excluded(row: Evidence) {
  return directive.test(row.text) || !!(row.language && !/^en(?:$|[-_])/i.test(row.language))
}
