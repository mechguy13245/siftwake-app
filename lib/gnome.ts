import type { Source } from './types'

export const gnomePolicy = 'GNOME Discourse · CC BY-SA 4.0 · https://discourse.gnome.org/tos'

// A small fixed catalog keeps product attribution and outbound requests under server control.
export function gnomeProduct(name: string) {
  const tag = name.trim().toLowerCase()
  if (tag !== 'gimp' && tag !== 'shotwell') return
  return { tag, key: 'GNOME_' + tag.toUpperCase() }
}

export function gnomeConfigured(
  s: Pick<Source, 'product' | 'configKey' | 'policy' | 'complete' | 'exportAllowed' | 'retentionDays'>,
) {
  const target = gnomeProduct(s.product)
  return (
    !!target &&
    target.key === s.configKey &&
    s.policy === gnomePolicy &&
    !s.complete &&
    !s.exportAllowed &&
    Number.isInteger(s.retentionDays) &&
    s.retentionDays >= 1 &&
    s.retentionDays <= 180
  )
}
