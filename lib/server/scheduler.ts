import { blobLease, commit, db, get, lease, list, maintenanceToken, Problem, type State } from './db'
import type { Source } from '../types'
import { needsPurge, windowChanged, purge, refresh, synchronize, approvedConfig } from './research'
import { day, iso, date } from './example'
import { checkDiscovery, discoveryDue } from './discovery'

// Hosted schedules run at most once in the 06 UTC hour. Allow delayed
// delivery throughout that hour, but only prune on the first local pass.
async function pruneIfDue() {
  const now = new Date()
  if (
    now.getUTCHours() !== 6 ||
    (!['vercel', 'inngest'].includes(process.env.HELION_SCHEDULER ?? '') && now.getUTCMinutes() >= 15)
  )
    return
  try {
    const { pruneRuns } = await import('./diagnostics')
    await pruneRuns()
  } catch {
    // Failure of a telemetry store must not block evidence deletion.
    console.warn('Diagnostic retention check failed.')
  }
}

function draftDue(w: State, now: Date) {
  return (
    now.getUTCDay() === 1 &&
    now.getUTCHours() >= 6 &&
    w.lastMonday !== now.toISOString().slice(0, 10) &&
    !w.demo &&
    w.evidence.length > 0
  )
}
function feedDue(w: State, s: Source, now: Date) {
  if (s.provider === 'manual' || !s.enabled || w.demo) return false
  const checked = w.scheduledRuns?.[s.id]
  if (!checked || !approvedConfig(w, s)) return true
  // Vercel's daily invocation can arrive earlier within the hour than yesterday's.
  return process.env.HELION_SCHEDULER === 'vercel'
    ? checked.slice(0, 10) !== now.toISOString().slice(0, 10)
    : now.getTime() - Date.parse(checked) >= (s.lastError ? day / 4 : day - 60000)
}
export function maintenanceDue(w: State) {
  const now = new Date()
  return (
    needsPurge(w) ||
    windowChanged(w) ||
    draftDue(w, now) ||
    discoveryDue(w, now.getTime()) ||
    w.sources.some((s) => feedDue(w, s, now))
  )
}

// Inngest persists step results. Keep customer content, names, source identifiers,
// workspace IDs and raw backend errors inside the studio server.
export async function dueTargets() {
  if (process.env.HELION_SCHEDULER !== 'inngest') return []
  try {
    await pruneIfDue()
    const { key } = await db()
    return (await list()).filter(maintenanceDue).map((w) => maintenanceToken(key, w.id))
  } catch {
    throw new Error('Unable to determine pending maintenance.')
  }
}
export async function checkTarget(token: string) {
  if (process.env.HELION_SCHEDULER !== 'inngest') return false
  try {
    const { key, blob, sql } = await db()
    if (blob) {
      return await blobLease(blob, (workspaces) => {
        const w = workspaces.find((item) => maintenanceToken(key, item.id) === token)
        if (!w || !maintenanceDue(w)) return { skip: false }
        return { id: w.id, run: () => maintain(w, checkDiscovery) }
      })
    }
    const [row] = await sql('SELECT id FROM studio_workspace WHERE maintenance_token=$1', [token])
    return typeof row?.id === 'string' ? await checkWorkspace(row.id) : false
  } catch {
    throw new Error('Unable to finish workspace maintenance.')
  }
}

export async function checkWorkspace(
  id: string,
  dependencies: { checkDiscovery?: (w: State) => Promise<void> } = {},
) {
  return lease(id, async () => maintain(await get(id), dependencies.checkDiscovery ?? checkDiscovery))
}

async function maintain(w: State, monitor: (w: State) => Promise<void>) {
  const due = needsPurge(w)
  if (due) purge(w)
  const started = iso()
  const now = new Date(started)
  const draft = draftDue(w, now)
  let researchChanged = due || draft || windowChanged(w)
  const discovery = discoveryDue(w, now.getTime())
  if (discovery) {
    await monitor(w)
  }
  // Four 45-second scans leave room in the five-minute lease for inference;
  // two scans leave room for the bounded website checks when both are due.
  // Prioritize unchecked feeds, then the oldest attempts. On a daily schedule
  // every feed is due again tomorrow, including those that ran today.
  const feeds = w.sources
    .filter((s) => feedDue(w, s, now))
    .sort((a, b) => (w.scheduledRuns?.[a.id] ?? '').localeCompare(w.scheduledRuns?.[b.id] ?? ''))
  const scanLimit = discovery ? 2 : 4
  let scans = 0
  for (const s of feeds) {
    w.scheduledRuns ??= {}
    if (!approvedConfig(w, s)) {
      s.lastError = 'Server authorization unavailable. Feed paused.'
      s.enabled = false
      delete s.since
    } else {
      if (scans >= scanLimit) continue
      scans++
      await synchronize(w, s)
    }
    w.scheduledRuns[s.id] = started
    researchChanged = true
  }
  if (researchChanged) await refresh(w)
  if (researchChanged || discovery) {
    w.lastScheduled = started
    if (draft && !w.analysisError) w.lastMonday = date()
    await commit(w)
  }
  return researchChanged || discovery
}
export async function tick() {
  await pruneIfDue()
  const all = await list()
  let updated = 0,
    missed = 0
  for (const w of all) {
    if (!maintenanceDue(w)) continue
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
