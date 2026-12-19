import type { AnalysisInput, Trend, Evidence, Source } from '../types'
const day = 86_400_000
export const compact = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')

// Expiry is inclusive: an observation exactly retentionDays old has already
// been removed. Calendar windows need every millisecond of the earliest day.
export function retainsWindow(source: Source, start: number, now: number): boolean {
  return !!source.since && Date.parse(source.since) <= start && start + source.retentionDays * day > now
}

// Half-open UTC intervals. Never pool markets, platforms, languages or products.
// Each source must attest to a complete feed. The denominator includes neutral
// and unclassified reviews, not just records that reached a decision.
export function reviewTrends(input: AnalysisInput, rows: Evidence[], ids: Set<string>): Trend[] {
  const now = Date.parse(input.now)
  const end = Math.floor(now / day) * day
  const start = end - 28 * day
  const bins = new Map<string, { trend: Trend; seen: Set<string> }>()
  for (const e of rows) {
    if (e.kind !== 'review') continue
    const at = Date.parse(e.date)
    if (!(at >= start && at < end)) continue
    const k = JSON.stringify([e.sourceId, compact(e.product), e.country, e.language])
    if (!bins.has(k))
      bins.set(k, {
        seen: new Set(),
        trend: {
          product: e.product,
          sourceId: e.sourceId,
          country: e.country || 'Unknown',
          language: e.language || 'Unknown',
          recent: 0,
          prior: 0,
          totalRecent: 0,
          totalPrior: 0,
          alert: false,
          reason: '',
        },
      })
    const { trend: t, seen } = bins.get(k)!
    const key = compact(e.text)
    if (seen.has(key)) continue
    seen.add(key)
    if (at < end - 14 * day) {
      t.totalPrior++
      if (ids.has(e.id)) t.prior++
    } else {
      t.totalRecent++
      if (ids.has(e.id)) t.recent++
    }
  }
  const result: Trend[] = []
  for (const { trend: t } of bins.values()) {
    if (!t.recent && !t.prior) continue
    const source = input.sources.find((s) => s.id === t.sourceId)!
    if (!source.complete || source.provider === 'reddit' || source.provider === 'manual')
      t.reason = 'Selected feedback only. No population trend.'
    else if (t.country === 'Unknown' || t.language === 'Unknown') t.reason = 'Market or language missing.'
    else if (t.country !== input.product.country) t.reason = 'Outside the focus market.'
    else if (
      source.lastError ||
      !source.lastSuccess ||
      !(Date.parse(source.lastSuccess) >= end) ||
      Date.parse(source.lastSuccess) > now
    )
      t.reason = 'Coverage is stale or incomplete.'
    else if (!retainsWindow(source, start, now)) t.reason = 'Two complete 14-day windows needed.'
    else if (Math.min(t.totalPrior, t.totalRecent) < 50) t.reason = 'Need 50 reviews in each window.'
    else if (t.recent < 5) t.reason = 'Fewer than five recent mentions.'
    // Integer products avoid a rounding error at exactly five points.
    else if ((t.recent * t.totalPrior - t.prior * t.totalRecent) * 20 < t.totalPrior * t.totalRecent)
      t.reason = 'No increase of five percentage points.'
    else {
      t.alert = true
      t.reason = 'Share rose by at least five points. Check the underlying reports.'
    }
    result.push(t)
  }
  return result.sort((a, b) => +b.alert - +a.alert || b.recent - a.recent)
}
