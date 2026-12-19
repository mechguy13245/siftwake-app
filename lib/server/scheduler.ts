import { commit, get, lease, list, Problem } from './db'
import { needsPurge, windowChanged, purge, refresh, synchronize, approvedConfig } from './research'
import { day, iso, date } from './example'

export async function checkWorkspace(id: string) {
  return lease(id, async () => {
    const w = await get(id)
    const due = needsPurge(w)
    if (due) purge(w)
    const started = iso()
    const monday = new Date().getUTCDay() === 1 && new Date().getUTCHours() >= 6
    const draft = monday && w.lastMonday !== date() && !w.demo && w.evidence.length > 0
    let changed = due || draft || windowChanged(w)
    // Four 45-second scans leave room in the five-minute lease for inference.
    // Due feeds beyond that budget are picked up by the following tick.
    let scans = 0
    for (const s of w.sources) {
      if (s.provider === 'manual' || !s.enabled || w.demo) continue
      w.scheduledRuns ??= {}
      const checked = w.scheduledRuns[s.id]
      if (!approvedConfig(w, s)) {
        s.lastError = 'Server authorization unavailable. Feed paused.'
        s.enabled = false
        delete s.since
      } else {
        // Vercel's daily invocation may arrive earlier within the hour than yesterday's.
        const alreadyChecked =
          checked &&
          (process.env.HELION_SCHEDULER === 'vercel'
            ? checked.slice(0, 10) === started.slice(0, 10)
            : Date.now() - Date.parse(checked) < (s.lastError ? day / 4 : day - 60000))
        if (alreadyChecked) continue
        if (scans >= 4) continue
        scans++
        await synchronize(w, s)
      }
      w.scheduledRuns[s.id] = started
      changed = true
    }
    if (changed) {
      await refresh(w)
      w.lastScheduled = started
      if (draft && !w.analysisError) w.lastMonday = date()
      await commit(w)
    }
    return changed
  })
}
export async function tick() {
  const all = await list()
  let updated = 0,
    missed = 0
  for (const w of all) {
    // Avoid acquiring a write lease for empty studios and idle examples.
    if (
      (w.demo || (!w.evidence.length && w.sources.every((s) => !s.enabled || s.provider === 'manual'))) &&
      !needsPurge(w) &&
      !windowChanged(w)
    )
      continue
    try {
      if (await checkWorkspace(w.id)) updated++
    } catch (e) {
      if (e instanceof Problem && e.status === 409) continue
      missed++
    }
  }
  if (missed) throw new Error('Studio maintenance incomplete')
  return { updated, workspaces: all.length }
}
