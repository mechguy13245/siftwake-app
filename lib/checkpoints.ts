import type { Decision } from './types'

const dayMs = 86_400_000
const days = [7, 30] as const

// Each outcome belongs to at most one window. Early outcomes stay in the log.
export function checkpointDay(shippedAt: string, at: number) {
  const elapsed = at - Date.parse(shippedAt)
  return days.findLast((day) => elapsed >= day * dayMs)
}

export function checkpoints({
  action,
  shippedAt,
  status,
  reviews,
}: Pick<Decision, 'shippedAt' | 'status' | 'reviews'> & Partial<Pick<Decision, 'action'>>) {
  if ((action && action !== 'test') || !shippedAt || status === 'invalidated') return []
  const active = checkpointDay(shippedAt, Date.now())
  const completed = new Set(reviews?.map((r) => checkpointDay(shippedAt, Date.parse(r.date))))
  return days.map((day) => {
    const when = Date.parse(shippedAt) + day * dayMs
    const done = completed.has(day)
    const missed = !done && active !== undefined && active > day
    return { day, when, done, missed, due: !done && active === day }
  })
}
