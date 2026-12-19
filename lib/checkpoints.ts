import type { Decision } from './types'

export function checkpoints(d: Decision) {
  if (!d.shippedAt || d.status === 'invalidated') return []
  const shipped = Date.parse(d.shippedAt)
  return [7, 30].map((day) => {
    const when = shipped + day * 86400000
    const done = !!d.reviews?.some((r) => Date.parse(r.date) >= when)
    return { day, when, done, due: !done && when <= Date.now() }
  })
}
