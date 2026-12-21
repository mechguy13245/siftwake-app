import { headline } from '../brief'
import { countryCode } from '../countries'
import { gnomeConfigured } from '../gnome'
import { manualThemes } from '../classification'
import { diagnostics } from './diagnostics'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { exists, expect, get, insert, list, lease, commit, Problem, type State } from './db'
import { invite, revoke, members, type Identity } from './auth'
import { accountId, canAccessWorkspace, initializeAccount, requireWorkspaceAccess } from './accounts'
import { date, example, iso, blank, vidlash, day } from './example'
import { normalize, parseCSV } from '../collect'
import {
  ingest,
  refresh,
  advance,
  approvedConfig,
  correctDecision,
  decide,
  ensureBrief,
  expiry,
  identifier,
  markdown,
  name,
  needsPurge,
  noteEvidenceChange,
  windowChanged,
  purge,
  remove,
  synchronize,
} from './research'
import { checkpoints } from '../checkpoints'
import { normalizeSiteUrl, SiteReadError } from '../discovery/site'
import { researchConfigured } from '../discovery/intelligence'
import { discover, checkDiscovery, reserveDiscovery } from './discovery'
import type { Source, Run, Overview } from '../types'

const country = z.string().transform(countryCode).pipe(z.string().length(2))
const question = z.string().trim().min(1).max(300)
const project = z.object({
  name,
  country,
  question,
  due: z.iso.date(),
  options: z.string().max(1200),
  competitors: z
    .array(
      z.object({
        name,
        job: z.string().trim().max(240),
        url: z
          .string()
          .max(500)
          .url()
          .refine((u) => {
            const url = new URL(u)
            return url.protocol === 'https:' && !url.password && !url.username
          })
          .optional(),
      }),
    )
    .max(50),
})
const policy = z.object({
  name,
  retentionDays: z.number().int().min(1).max(365),
  expires: z.iso.date().refine((d) => d >= date()),
  policy: z.string().trim().min(3).max(250),
  exportAllowed: z.boolean(),
  authorized: z.literal(true),
})
const feed = policy.extend({
  provider: z.enum(['apple', 'play', 'reddit', 'licensed', 'gnome']),
  product: name,
  configKey: z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/),
  complete: z.boolean(),
})
export async function initialize() {
  if (await exists('demo-gateleaf')) return
  // Deterministic IDs also prevent two cold starts creating duplicate workspaces.
  const w = example('demo-vidlash')
  await refresh(w)
  await insert(w)
  await insert(blank('studio-vidlash', vidlash()))
  const g = example('demo-gateleaf')
  await refresh(g)
  await insert(g)
}
// An owner may see the state of a second product without receiving any of its quotes.
// Suppress derived fields if that workspace has not yet caught up with expiry.
function overview(w: State): Overview {
  const pending = needsPurge(w) || windowChanged(w)
  if (pending) purge(w) // the read-only copy returned from list(), never persisted
  const issues = w.sources.filter(
    (s) =>
      s.expires < date() ||
      !approvedConfig(w, s) ||
      !!s.lastError ||
      (s.enabled &&
        s.provider !== 'manual' &&
        (!s.lastSuccess || Date.now() - Date.parse(s.lastSuccess) > 2 * day)),
  )
  const active = new Set(w.sources.filter((s) => s.enabled).map((s) => s.id))
  return {
    evidence: w.evidence.filter((e) => active.has(e.sourceId)).length,
    findings: pending ? 0 : (w.analysis?.findings.length ?? 0),
    top: pending ? undefined : headline(w),
    due: w.product.due,
    planned: w.decisions.filter((d) => d.status === 'planned').length,
    followUps:
      w.decisions.flatMap(checkpoints).filter((c) => c.due).length +
      w.decisions.filter(
        (d) =>
          (d.action === 'watch' || d.action === 'interview') &&
          d.status === 'planned' &&
          d.due &&
          d.due <= date(),
      ).length,
    issues: issues.length,
    approved: !!w.approved && !pending,
    needsRefresh: pending || !!w.analysisError,
    country: w.product.country,
    website: w.discovery && {
      status: w.discovery.status,
      competitors: w.discovery.competitors.length,
      changes: w.discovery.changes.length,
      monitoring: w.discovery.monitoring,
      lastChecked: w.discovery.lastChecked,
      nextCheck: w.discovery.nextCheck,
    },
  }
}
export async function snapshot(user: Identity, requested?: string) {
  const ownerAccount = accountId(user)
  if (requested && user.scope) expect(user.scope === requested, 'No access to this workspace.', 403)
  let defaultId = 'demo-vidlash'
  // A request for an inaccessible workspace must not provision, purge or lease
  // anything before access is checked. Default entry is the only bootstrap path.
  if (!user.scope && !requested) {
    if (ownerAccount !== undefined) defaultId = await initializeAccount(user)
    else await initialize()
  }
  const all = (await list(user.scope)).filter((w) => canAccessWorkspace(user, w))
  const id = user.scope || requested || defaultId
  let w = all.find((s) => s.id === id)
  if (requested || ownerAccount !== undefined) requireWorkspaceAccess(user, w)
  expect(w, 'Workspace unavailable.', 404)
  if (needsPurge(w) || windowChanged(w)) {
    w = await lease(id, async () => {
      const live = await get(id)
      requireWorkspaceAccess(user, live)
      purge(live)
      await refresh(live)
      await commit(live)
      return live
    })
  }
  const {
    accountId: _accountId,
    discoverySnapshots: _discoverySnapshots,
    discoveryAttempts: _discoveryAttempts,
    discoveryRuns: _discoveryRuns,
    discoveryTargets: _discoveryTargets,
    cursors,
    lastCheck,
    lastMonday,
    scheduledRuns,
    researchRuns,
    ...workspace
  } = w
  workspace.configStatus = Object.fromEntries(w.sources.map((s) => [s.id, approvedConfig(w, s)]))
  if (user.role !== 'owner')
    workspace.sources = workspace.sources.map((s) => ({
      ...s,
      configKey: '',
      policy: s.policy ? 'Approved' : '',
    }))
  return {
    workspace,
    user: { name: user.name, role: user.role, local: user.local },
    workspaces: all.map((x) => ({
      id: x.id,
      name: x.product.name,
      demo: x.demo,
      ...(user.role === 'owner' ? { overview: overview(x.id === id ? w : x) } : {}),
    })),
    ...(user.role === 'owner' ? { diagnostics: await diagnostics(w) } : {}),
    members: user.role === 'owner' ? await members(id) : [],
  }
}

function validatePublicFeed(source: Source) {
  if (source.provider === 'gnome')
    expect(
      gnomeConfigured(source),
      'Select a supported GNOME product and keep the feed in-app only, sampled and limited to 180 days.',
    )
}
function changeSource(w: State, p: Record<string, unknown>) {
  if (p.action === 'source') {
    expect(!w.demo, 'Connect feeds in a private workspace.')
    const { authorized, ...v } = feed.parse(p)
    expect(
      !w.sources.some((s) => s.configKey === v.configKey),
      v.provider === 'gnome'
        ? 'This product already has a GNOME Discourse source.'
        : 'This environment prefix is already in use.',
    )
    expect(w.sources.length < 21, 'A workspace supports up to 20 feeds.')
    expect(
      [w.product.name, ...w.product.competitors.map((c) => c.name)].includes(v.product),
      'Choose your product or a competitor in your research focus.',
    )
    expect(
      !['apple', 'play'].includes(v.provider) || v.product === w.product.name,
      'Publisher APIs may only cover your own app.',
    )
    const source: Source = {
      ...v,
      id: randomUUID(),
      enabled: false,
      complete: v.complete && v.provider !== 'reddit',
    }
    validatePublicFeed(source)
    source.enabled = approvedConfig(w, source)
    w.sources.push(source)
    return source.enabled
      ? 'Feed enabled. Sync it now or wait for the daily check.'
      : 'Feed saved and paused. Configure credentials on the server to enable.'
  }
  const s = w.sources.find((x) => x.id === p.id)
  expect(s, 'Unknown source.', 404)
  if (p.action === 'policy') {
    const { authorized, ...update } = policy.parse(p)
    validatePublicFeed({ ...s, ...update })
    // Longer terms cannot fill earlier gaps. Restart the coverage clock.
    if (update.retentionDays > s.retentionDays || update.expires > s.expires) delete s.since
    Object.assign(s, update)
    for (const e of w.evidence)
      if (e.sourceId === s.id) e.expiresAt = expiry(s, e.importedAt, e.date, e.expiresAt)
    purge(w)
    return 'Updated the source agreement.'
  }
  if (p.action === 'disconnect') {
    remove(w, new Set(w.evidence.filter((e) => e.sourceId === s.id).map((e) => e.id)))
    delete w.cursors[s.id]
    w.runs = w.runs.filter((r) => r.sourceId !== s.id)
    if (s.provider === 'manual') {
      s.enabled = false
      delete s.since
      delete s.lastSuccess
    } else w.sources = w.sources.filter((x) => x.id !== s.id)
    return 'Source data removed.'
  }
  if (!s.enabled) {
    expect(s.expires >= date(), 'Renew the source agreement before enabling it.')
    expect(approvedConfig(w, s), 'Credentials or workspace binding missing. Configure the server first.')
  }
  s.enabled = !s.enabled
  delete s.since
  return s.enabled ? 'Source enabled.' : 'Source paused. Its evidence is excluded from analysis.'
}

type Params = Record<string, unknown>
function website(value: unknown) {
  try {
    return normalizeSiteUrl(z.string().max(2048).parse(value))
  } catch (error) {
    if (error instanceof SiteReadError) throw new Problem(error.message)
    throw error
  }
}
function requireResearch() {
  expect(researchConfigured(), 'Live competitor discovery is not configured on this server yet.', 503)
}
const discoveryMessage = (w: State) =>
  w.discovery?.error ||
  (w.discovery?.monitoring
    ? 'Competitors researched. Daily website monitoring is enabled.'
    : 'Competitors researched. Website monitoring remains paused.')
async function reserveSearch(user: Identity, w: State, create = false) {
  // Lock account cost reservations separately from workspace state. This also
  // prevents simultaneous create requests from bypassing the daily search cap.
  await lease('discovery-account-' + (accountId(user) ?? 'legacy'), async () => {
    reserveDiscovery(
      w,
      (await list()).filter((item) => canAccessWorkspace(user, item)),
    )
    if (create) await insert(w)
    else await commit(w)
  })
}
export async function execute(user: Identity, p: Params) {
  const ownerAccount = accountId(user)
  const action = identifier.parse(p.action)
  const owner = user.role === 'owner'
  const canReview = user.role !== 'analyst'
  const canEdit = user.role !== 'reviewer'
  if (action === 'select') return { data: await snapshot(user, identifier.parse(p.id)) }
  if (action === 'discoverCreate') {
    expect(owner && !user.scope, 'Owner access required.', 403)
    requireResearch()
    const url = website(p.url)
    const market = p.country ? country.parse(p.country) : ''
    const workspace = blank(randomUUID(), {
      name: p.name ? name.parse(p.name) : new URL(url).hostname,
      question: p.question ? question.parse(p.question) : '',
      country: market,
      due: date(7),
      options: '',
      competitors: [],
    })
    if (!market) workspace.setupRequired = true
    if (ownerAccount !== undefined) workspace.accountId = ownerAccount
    await reserveSearch(user, workspace, true)
    await lease(workspace.id, async () => {
      await discover(workspace, url)
      await commit(workspace)
    })
    return { data: await snapshot(user, workspace.id), message: discoveryMessage(workspace) }
  }
  if (action === 'create') {
    expect(owner && !user.scope, 'Owner access required.', 403)
    const product = project.parse({
      name: p.name,
      question: p.question,
      country: p.country,
      due: date(7),
      options: '',
      competitors: [],
    })
    const id = randomUUID()
    const workspace = blank(id, product)
    if (ownerAccount !== undefined) workspace.accountId = ownerAccount
    await insert(workspace)
    return { data: await snapshot(user, id), message: 'Created a private workspace.' }
  }
  const id = identifier.parse(p.workspace)
  expect(!user.scope || user.scope === id, 'No access to this workspace.', 403)
  requireWorkspaceAccess(user, (await list(id))[0])
  let run: Run | undefined, message: string | undefined, key: string | undefined, report: string | undefined
  let savedId: string | undefined
  await lease(id, async () => {
    const w = await get(id)
    requireWorkspaceAccess(user, w)
    expect(w.revision === p.revision, 'This workspace changed. Refresh to see its latest version.', 409)
    expect(
      !w.setupRequired ||
        ['product', 'invite', 'revoke', 'discover', 'discoveryRefresh', 'discoveryMonitor'].includes(action),
      'Set up customer research first: add the market and research question in Customer evidence.',
    )
    if (needsPurge(w) || windowChanged(w)) {
      purge(w)
      await refresh(w)
      await commit(w)
      throw new Problem('The reporting or retention window changed. Refresh and try again.', 409)
    }
    let recompute = false
    switch (action) {
      case 'discover': {
        expect(owner, 'Owner access required.', 403)
        expect(!w.demo, 'Start website research in a private workspace.')
        requireResearch()
        const url = website(p.url)
        if (w.discovery?.lastDiscovered)
          expect(
            new URL(w.discovery.url).hostname.replace(/^www\./, '') ===
              new URL(url).hostname.replace(/^www\./, ''),
            'Create a new workspace to research a different product website.',
          )
        await reserveSearch(user, w)
        await discover(w, url)
        message = discoveryMessage(w)
        break
      }
      case 'discoveryRefresh': {
        expect(owner, 'Owner access required.', 403)
        expect(
          !w.demo && w.discovery?.lastDiscovered,
          'Run competitor discovery before checking for changes.',
        )
        expect(
          Date.now() - Date.parse(w.discovery.lastChecked) >= 60000,
          'Please wait a minute between website checks.',
          429,
        )
        await checkDiscovery(w)
        message = w.discovery.error || 'Website check complete. Changes appear in your competitive landscape.'
        break
      }
      case 'discoveryMonitor': {
        expect(owner, 'Owner access required.', 403)
        expect(!w.demo && w.discovery?.lastDiscovered, 'Run competitor discovery before enabling monitoring.')
        w.discovery.monitoring = z.boolean().parse(p.enabled)
        w.discovery.nextCheck = w.discovery.monitoring ? iso() : undefined
        message = w.discovery.monitoring ? 'Daily website monitoring resumed.' : 'Website monitoring paused.'
        break
      }
      case 'invite':
      case 'revoke':
        expect(owner, 'Owner access required.', 403)
        if (action === 'invite') key = await invite(w.id, p)
        else await revoke(w.id, identifier.parse(p.id))
        return
      case 'product': {
        expect(canEdit, 'Analyst access required.', 403)
        const next = project.parse(p.product)
        const names = [next.name, ...next.competitors.map((c) => c.name)]
        expect(
          new Set(names.map((s) => s.toLowerCase())).size === names.length,
          'Product names must be unique.',
        )
        expect(
          w.sources.every((s) => s.provider === 'manual' || names.includes(s.product)),
          'Remove the associated feed before renaming or removing its product.',
        )
        if (w.product.name !== next.name) {
          expect(!w.evidence.length, 'Create a new workspace to change the product after importing evidence.')
        }
        expect(
          w.evidence.every((e) => names.includes(e.product)),
          'Remove retained evidence for that competitor before renaming or removing it.',
        )
        message = w.setupRequired ? 'Customer research is set up.' : 'Research focus saved.'
        w.product = next
        delete w.setupRequired
        recompute = true
        break
      }
      case 'policy':
      case 'toggle':
      case 'disconnect':
      case 'source':
        expect(owner, 'Owner access required.', 403)
        message = changeSource(w, p)
        recompute = true
        break
      case 'sync': {
        expect(owner, 'Owner access required.', 403)
        const s = w.sources.find((x) => x.id === p.id)
        expect(s, 'Unknown source.', 404)
        run = await synchronize(w, s)
        w.scheduledRuns ??= {}
        w.scheduledRuns[s.id] = run.at
        recompute = true
        message = run.errors[0] || 'Sync complete.'
        break
      }
      case 'note':
      case 'csv':
      case 'edit': {
        expect(canEdit, 'Analyst access required.', 403)
        expect(p.consent === true, 'Confirm that this evidence is authorized for local analysis.')
        const source = w.sources.find((s) => s.id === 'manual')!
        const edit = action === 'edit' ? identifier.parse(p.id) : undefined
        if (edit)
          expect(
            w.evidence.some((e) => e.sourceId === 'manual' && e.id === edit),
            'Manual record unavailable.',
            404,
          )
        const batch =
          action === 'csv'
            ? parseCSV(z.string().max(3000000).parse(p.csv))
            : { rows: [normalize(p.record)], errors: [] }
        const revisions = action === 'note' && new Map(w.evidence.map((e) => [e.id, e.revision]))
        run = ingest(w, source, batch.rows, batch.errors, [], edit, batch.rowNumbers)
        if (action !== 'csv' && run.errors.length) throw new Problem(run.errors[0])
        recompute = Boolean(run.accepted || run.updated || run.deleted)
        if (recompute) {
          if (edit) savedId = edit
          else if (revisions) savedId = w.evidence.find((e) => revisions.get(e.id) !== e.revision)?.id
        }
        message =
          run.errors[0] ||
          (!recompute ? 'Already in evidence.' : edit ? 'Evidence updated.' : 'Evidence saved.')
        break
      }
      case 'classify': {
        expect(canEdit, 'Analyst access required.', 403)
        const recordId = identifier.parse(p.id)
        const row = w.evidence.find((e) => e.id === recordId)
        expect(row, 'Evidence unavailable.', 404)
        const source = w.sources.find((s) => s.id === row.sourceId)
        expect(
          source?.enabled && source.policy.trim() && source.expires >= date(),
          'Source is paused or expired.',
        )
        const current = w.analysis?.observations.find((o) => o.evidenceId === row.id)
        expect(
          current && (current.sentiment === 'review' || row.classification),
          'This record is not awaiting review.',
        )
        const theme = z.string().parse(p.theme)
        expect(manualThemes(row).includes(theme), 'Choose an available topic.')
        const sentiment = z.enum(['positive', 'negative', 'mixed', 'neutral']).parse(p.sentiment)
        if (theme === row.classification?.theme && sentiment === row.classification.sentiment) {
          message = 'Classification unchanged.'
          break
        }
        row.classification = { theme, sentiment, by: user.name, at: iso() }
        row.revision++
        noteEvidenceChange(w, row, ['Classification'])
        savedId = row.id
        recompute = true
        message = 'Classification saved.'
        break
      }
      case 'delete': {
        expect(canEdit, 'Analyst access required.', 403)
        const recordId = identifier.parse(p.id)
        expect(
          w.evidence.some((e) => e.id === recordId),
          'Evidence unavailable.',
          404,
        )
        remove(w, new Set([recordId]))
        recompute = true
        message = 'Evidence removed.'
        break
      }
      case 'analyze':
        expect(canEdit, 'Analyst access required.', 403)
        recompute = true
        message = 'Brief refreshed.'
        break
      case 'approve':
        expect(canReview, 'Reviewer access required.', 403)
        ensureBrief(w)
        w.approved = { by: user.name, at: iso() }
        message = 'Brief approved.'
        break
      case 'export':
        expect(canReview, 'Reviewer access required.', 403)
        report = markdown(w)
        return
      case 'decide':
      case 'correctDecision':
        expect(canReview, 'Reviewer access required.', 403)
        if (action === 'decide') decide(w, p, user.name)
        else correctDecision(w, p, user.name)
        message = action === 'decide' ? 'Decision logged.' : 'Correction saved in decision history.'
        break
      case 'ship':
      case 'checkin':
      case 'outcome':
        expect(canReview, 'Reviewer access required.', 403)
        advance(w, p)
        message =
          action === 'ship'
            ? 'Marked as shipped.'
            : action === 'checkin'
              ? 'Check-in recorded.'
              : 'Outcome recorded.'
        break
      default:
        throw new Problem('Unknown studio action.')
    }
    if (recompute) {
      await refresh(w)
      if (w.analysisError) message = w.analysisError
    }
    await commit(w)
  })
  return { data: await snapshot(user, id), run, message, key, markdown: report, savedId }
}
