'use client'
import { Fragment, useEffect, useLayoutEffect, useState, useMemo, useRef } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronRight,
  ChevronsUpDown,
  Database,
  Download,
  Files,
  Folders,
  FlaskConical,
  Layers,
  LayoutDashboard,
  LogOut,
  LockKeyhole,
  Menu,
  Plus,
  RefreshCw,
  Settings2,
  Tags,
  Users2,
  X,
} from 'lucide-react'
import type { Snapshot, Act, Evidence, Finding, ControlProps } from '../lib/types'
import { exportBlockers, questionGap } from '../lib/brief'
import { Control, ResearchSetup } from '../components/Control'
import { Competitors } from '../components/Competitors'
import { CreateWorkspace } from '../components/CreateWorkspace'
import { Portfolio } from '../components/Portfolio'
import { Pricing } from '../components/Pricing'
import { useBillingPreview } from '../components/useBillingPreview'
import { AccountAuth, AccountScreen, AuthShell } from '../components/AccountAuth'
import { PublicResources } from '../components/PublicResources'
import {
  EvidenceSaveNotice,
  EvidenceDetails,
  EvidenceEditor,
  Inbox,
  type Filter,
  type Editor,
} from '../components/Evidence'
import { Decisions, DecisionDetail, LogDecision } from '../components/Decisions'
import { Brief, FindingDialog } from '../components/Brief'
import { Overview } from '../components/Overview'
import { organize } from '../components/analysisView'
import { Brand, Badge, Chip, ErrorText, Modal, iso, formatCount, formatDate } from '../components/ui'

const nav = {
  brief: { key: 'Overview', icon: LayoutDashboard },
  report: { key: 'Decision brief', icon: Layers },
  evidence: { key: 'Customer evidence', icon: Files },
  decisions: { key: 'Decisions', icon: BookOpenCheck },
  watchlist: { key: 'Competitors', icon: Users2 },
  sources: { key: 'Sources', icon: Database },
  settings: { key: 'Settings', icon: Settings2 },
  pricing: { key: 'Pricing', icon: Tags },
}
type Tab = keyof typeof nav
const order = Object.keys(nav) as Tab[]
const groups: { label: string; tabs: Tab[] }[] = [
  { label: 'Competitor intelligence', tabs: ['brief', 'watchlist'] },
  { label: 'Customer research', tabs: ['report', 'evidence', 'decisions'] },
  { label: 'Workspace', tabs: ['sources', 'settings', 'pricing'] },
]
function currentTab() {
  const id = location.hash.slice(1).split('?')[0] as Tab
  return order.includes(id) ? id : 'brief'
}
function routeParams() {
  return new URLSearchParams(location.hash.split('?')[1])
}
function routeFilter(w: Snapshot['workspace']): Filter {
  if (currentTab() !== 'evidence') return {}
  const params = routeParams()
  if (params.get('workspace') !== w.id) return {}
  const filter: Filter = {}
  const product = params.get('product'),
    source = params.get('source'),
    tone = params.get('tone'),
    kind = params.get('kind')
  if (product && w.evidence.some((e) => e.product === product)) filter.product = product
  if (source && w.sources.some((s) => s.id === source)) filter.source = source
  if (tone && ['neutral', 'mixed', 'negative', 'positive', 'review', 'unclassified'].includes(tone))
    filter.tone = tone
  if (kind && w.evidence.some((e) => e.kind === kind)) filter.kind = kind as Filter['kind']
  if (params.get('search')) filter.search = params.get('search')!.slice(0, 4000)
  return filter
}
function writeRoute(tab: Tab, id?: string, filter: Filter = {}, replace = false) {
  const params = new URLSearchParams()
  if (id) params.set('workspace', id)
  if (tab === 'evidence') for (const [key, value] of Object.entries(filter)) if (value) params.set(key, value)
  const hash = '#' + tab + (params.size ? '?' + params.toString() : '')
  if (location.hash === hash && !history.state?.siftwakeModal) return
  if (replace || history.state?.siftwakeModal) history.replaceState(null, '', hash)
  else history.pushState(null, '', hash)
}
const lastWorkspace = 'helion.activeWorkspace'
function storedWorkspace() {
  try {
    return localStorage.getItem(lastWorkspace)
  } catch {
    return null
  }
}
function rememberWorkspace(id?: string) {
  // No key or evidence belongs in web storage.
  try {
    if (id) localStorage.setItem(lastWorkspace, id)
    else localStorage.removeItem(lastWorkspace)
  } catch {}
}
type ActionResult = Awaited<ReturnType<Act>> & { data?: Snapshot; error?: string; local?: boolean }
async function parse(response: Response) {
  let body: ActionResult
  try {
    body = await response.json()
  } catch {
    throw Error(
      response.status === 413
        ? 'The upload is too large. Split the CSV and retry.'
        : 'Could not read the studio response. Please retry.',
    )
  }
  return body
}
const successes: Record<string, string> = {
  create: 'Workspace created',
  note: 'Evidence added',
  edit: 'Evidence updated',
  delete: 'Record removed',
  analyze: 'Analysis complete',
  decide: 'Decision saved',
  ship: 'Marked as shipped',
  outcome: 'Outcome recorded',
  approve: 'Brief approved',
}
/** Website research actions. Their request can succeed while some pages could not be read. */
const researchActions = ['discover', 'discoverCreate', 'discoveryRefresh']
type Notice = { text: string; warning: boolean; expanded?: boolean }

export default function Page() {
  const [data, setData] = useState<Snapshot>()
  const [loading, setLoading] = useState(true)
  const [problem, setProblem] = useState('')
  const [local, setLocal] = useState(false)
  const [signup, setSignup] = useState(false)
  const [pending, setPending] = useState('')
  const lock = useRef(false)
  const [notice, setNotice] = useState<Notice>()
  const opened = useRef('')
  const [tab, setTab] = useState<Tab>('brief')
  useEffect(() => {
    const controller = new AbortController()
    const handle = () => {
      const next = routeParams().get('workspace')
      if (next && opened.current && next !== opened.current) {
        location.reload()
        return
      }
      setTab(currentTab())
      window.scrollTo({ top: 0 })
    }
    handle()
    window.addEventListener('hashchange', handle)
    ;(async () => {
      try {
        const active = routeParams().get('workspace') || storedWorkspace()
        const load = (id?: string | null) =>
          fetch('/api/studio' + (id ? '?workspace=' + encodeURIComponent(id) : ''), {
            cache: 'no-store',
            signal: controller.signal,
          })
        let response = await load(active)
        if (active && [403, 404].includes(response.status)) {
          rememberWorkspace()
          response = await load()
        }
        const r = await parse(response)
        if (response.status === 401) {
          setLocal(!!r.local)
          setSignup(new URLSearchParams(location.search).get('entry') === 'signup')
          return
        }
        if (!response.ok || (!r.data && !('workspace' in r)))
          throw Error(r.error || 'Could not open the workspace.')
        const snapshot = r.data ?? (r as unknown as Snapshot)
        opened.current = snapshot.workspace.id
        if (!snapshot.workspaces.some((ws) => ws.id === storedWorkspace())) rememberWorkspace()
        else if (active) rememberWorkspace(snapshot.workspace.id)
        const url = new URL(location.href)
        if (url.searchParams.has('entry') || url.searchParams.has('message')) {
          url.searchParams.delete('entry')
          url.searchParams.delete('message')
          history.replaceState(history.state, '', url)
        }
        const initialTab = currentTab()
        writeRoute(initialTab, snapshot.workspace.id, routeFilter(snapshot.workspace), true)
        setTab(initialTab)
        setData(snapshot)
        setLocal(snapshot.user.local)
      } catch (e) {
        if (!controller.signal.aborted) setProblem((e as Error).message)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    })()
    const sessionChanged = (e: StorageEvent) => {
      if (e.key === 'helion.sessionChanged') location.reload()
    }
    window.addEventListener('storage', sessionChanged)
    return () => {
      window.removeEventListener('hashchange', handle)
      window.removeEventListener('storage', sessionChanged)
      controller.abort()
    }
  }, [])
  useEffect(() => {
    if (loading || problem) return
    const controller = new AbortController()
    let checking = false
    const signature = (snapshot: Snapshot) =>
      JSON.stringify({
        user: snapshot.user,
        workspace: snapshot.workspace.id,
        access: snapshot.workspaces.map((workspace) => workspace.id).sort(),
      })
    const checkSession = async () => {
      if (document.visibilityState !== 'visible' || checking) return
      checking = true
      try {
        const response = await fetch(
          '/api/studio' + (data ? '?workspace=' + encodeURIComponent(data.workspace.id) : ''),
          {
            cache: 'no-store',
            signal: controller.signal,
          },
        )
        if ([401, 403, 404].includes(response.status)) {
          if (data) location.reload()
          return
        }
        if (response.ok) {
          const snapshot: Snapshot = await response.json()
          if (!data || signature(snapshot) !== signature(data)) location.reload()
        }
      } catch {
        // A temporary network error must not discard a draft. The server still checks every action.
      } finally {
        checking = false
      }
    }
    window.addEventListener('focus', checkSession)
    document.addEventListener('visibilitychange', checkSession)
    return () => {
      controller.abort()
      window.removeEventListener('focus', checkSession)
      document.removeEventListener('visibilitychange', checkSession)
    }
  }, [data, loading, problem])
  useEffect(() => {
    // An expanded warning is being read, so it stays until dismissed.
    if (!notice || notice.expanded) return
    // Warnings explain what could not be read, so they stay up longer.
    const timer = setTimeout(() => setNotice(undefined), notice.warning ? 9000 : 4600)
    return () => clearTimeout(timer)
  }, [notice])
  function go(next: Tab, filter?: Filter) {
    writeRoute(next, opened.current, filter)
    setTab(next)
    window.scrollTo({ top: 0 })
  }
  const act: Act = async (action, params = {}) => {
    if (lock.current) throw Error('Wait for the current request to finish.')
    lock.current = true
    setPending(action)
    setNotice(undefined)
    try {
      const response = await fetch('/api/studio', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action,
          workspace: data?.workspace.id,
          revision: data?.workspace.revision,
          ...params,
        }),
      })
      // Keep the editor and its unsaved fields open on a conflict. Never replay a stale edit.
      const r = await parse(response)
      if (response.status === 409) {
        const message = r.error || 'The workspace changed. Refresh and try again.'
        throw Error(
          /refresh/i.test(message) ? message + ' Copy any unsaved work before refreshing.' : message,
        )
      }
      if (response.status === 401) {
        opened.current = ''
        setData(undefined)
        setLocal(!!r.local)
      }
      if ([403, 404].includes(response.status) && action === 'select') {
        rememberWorkspace()
        location.reload()
      }
      if (!response.ok) throw Error(r.error || 'The operation failed. Please retry.')
      if (action === 'logout') {
        setData(undefined)
        opened.current = ''
      }
      if (r.data) {
        if (action === 'login' || action === 'local') {
          const wanted = routeParams().get('workspace') || storedWorkspace()
          if (wanted && wanted !== r.data.workspace.id && r.data.workspaces.some((x) => x.id === wanted)) {
            const response = await fetch('/api/studio?workspace=' + encodeURIComponent(wanted), {
              cache: 'no-store',
            })
            if (response.ok) r.data = (await response.json()) as Snapshot
          }
        }
        opened.current = r.data.workspace.id
        setData(r.data)
        if (['create', 'discoverCreate', 'select', 'login', 'local'].includes(action))
          rememberWorkspace(r.data.workspace.id)
        if (r.data.user.local) setLocal(true)
      }
      if (['logout', 'login', 'local'].includes(action))
        try {
          localStorage.setItem('helion.sessionChanged', String(Date.now()))
        } catch {}
      if (['create', 'discoverCreate', 'discover', 'discoveryRefresh', 'select', 'logout'].includes(action))
        go('brief')
      if ((action === 'login' || action === 'local') && r.data)
        go(currentTab(), routeFilter(r.data.workspace))
      const site = r.data?.workspace.discovery
      const incomplete =
        researchActions.includes(action) &&
        !!site &&
        (site.status !== 'ready' || !!site.error || !!site.profile.error)
      if (r.data?.workspace.analysisError) setNotice({ text: r.data.workspace.analysisError, warning: true })
      else if (r.message || successes[action])
        setNotice({ text: r.message || successes[action], warning: incomplete })
      return r
    } catch (e) {
      throw e instanceof TypeError ? Error('Could not reach the studio. Check the connection and retry.') : e
    } finally {
      lock.current = false
      setPending('')
    }
  }
  if (problem)
    return (
      <main className="gate">
        <Brand />
        <div className="gate-panel">
          <ErrorText message={problem} />
          <button className="btn" onClick={() => location.reload()}>
            <RefreshCw size={15} />
            Retry
          </button>
        </div>
      </main>
    )
  if (loading) return (
    <>
      <Skeleton />
      <noscript>
        <main className="public-review">
          <h1>Siftwake</h1>
          <p>Siftwake uses AI to group feedback and can use a language model for competitor discovery. A sample brief shows how 13 of 37 fictional records about revision costs led to a proposed product test.</p>
          <p>Sign-in requires JavaScript. You can still read the sample brief, pricing, and policies.</p>
          <PublicResources />
        </main>
      </noscript>
    </>
  )
  if (!data)
    return signup ? <AccountScreen mode="signup" /> : <Login local={local} act={act} busy={!!pending} />
  return (
    <>
      <Studio
        key={data.workspace.id}
        data={data}
        tab={tab}
        go={go}
        act={act}
        busy={!!pending}
        pending={pending}
      />
      {notice && <Toast notice={notice} update={setNotice} dismiss={() => setNotice(undefined)} />}
    </>
  )
}

/** First load: the shape of the app frame instead of a spinner. It has no headings on purpose. */
function Skeleton() {
  return (
    <div className="app-skeleton" aria-busy="true">
      <p className="sr-only" role="status">
        Loading workspace
      </p>
      <div className="rail" aria-hidden="true">
        <Brand inverse />
        <span className="bone bone-switch" />
        {groups.map(({ label, tabs }) => (
          <Fragment key={label}>
            <span className="bone bone-eyebrow" />
            {tabs.map((tab) => (
              <span key={tab} className="bone bone-nav" />
            ))}
          </Fragment>
        ))}
      </div>
      <div className="mobile-nav" aria-hidden="true">
        <span className="bone bone-menu" />
        <Brand />
        <span className="bone bone-switcher" />
      </div>
      <div className="main" aria-hidden="true">
        <div className="content">
          <span className="bone bone-context" />
          <span className="bone bone-title" />
          <span className="bone bone-subtitle" />
          <div className="skeleton-cards">
            {['wide', '', ''].map((size, i) => (
              <div key={i} className={'panel skeleton-card ' + size}>
                <span className="bone" />
                <span className="bone" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/** Phone toasts show a warning's first sentence; the rest stays in the live region and behind More. */
function Toast({
  notice,
  update,
  dismiss,
}: {
  notice: Notice
  update: (next: Notice) => void
  dismiss: () => void
}) {
  const end = notice.warning ? notice.text.search(/[.!?]\s/) : -1
  const lead = end < 0 ? notice.text : notice.text.slice(0, end + 1)
  const rest = end < 0 ? '' : notice.text.slice(end + 2)
  return (
    <div
      role="status"
      className="toast"
      data-tone={notice.warning ? 'warning' : undefined}
      data-expanded={notice.expanded || undefined}
    >
      {notice.warning ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
      <span className="toast-text">
        {lead}
        {rest && <span className="toast-rest"> {rest}</span>}
      </span>
      {rest && (
        <button
          className="toast-more"
          aria-expanded={!!notice.expanded}
          onClick={() => update({ ...notice, expanded: !notice.expanded })}
        >
          {notice.expanded ? 'Less' : 'More'}
        </button>
      )}
      <button aria-label="Dismiss message" onClick={dismiss}>
        <X size={15} />
      </button>
    </div>
  )
}

/** The hidden comma stops assistive tech from reading the label and count as one word. */
function NavCount({ value }: { value: number }) {
  return (
    <span className="nav-count">
      <span className="sr-only">, </span>
      {value}
    </span>
  )
}

function Login({ act, busy, local }: { act: Act; busy: boolean; local: boolean }) {
  const [error, setError] = useState('')
  const login = (key?: string) => {
    setError('')
    act(key === undefined ? 'local' : 'login', key === undefined ? {} : { key }).catch((e) =>
      setError(e.message),
    )
  }
  return (
    <AuthShell title="Studio sign in">
      <AccountAuth mode="login">
        <p className="muted">
          Joining an existing workspace? Use the access key from its owner. If you lost yours, ask them to
          replace it in Settings.
        </p>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            login(String(new FormData(e.currentTarget).get('key')).trim())
          }}
        >
          <label className="field">
            Access key
            <input
              type="password"
              name="key"
              placeholder="Your access key"
              required
              autoComplete="current-password"
            />
          </label>
          <ErrorText message={error} />
          <button disabled={busy} className="btn primary">
            Sign in <ArrowRight size={16} />
          </button>
          {local && (
            <button type="button" className="btn" disabled={busy} onClick={() => login()}>
              Open local studio
            </button>
          )}
        </form>
      </AccountAuth>
    </AuthShell>
  )
}

function Studio({
  data,
  act,
  busy,
  tab,
  go,
  pending,
}: Omit<ControlProps, 'tab'> & { tab: Tab; go: (tab: Tab, filter?: Filter) => void; pending: string }) {
  const w = data.workspace,
    p = w.product
  const index = useMemo(() => organize(w), [w])
  const [panel, setPanel] = useState<'menu' | 'switch' | 'portfolio' | 'create' | 'approve' | 'logout'>()
  const [editor, setEditor] = useState<Editor>()
  const [finding, setFinding] = useState<Finding>()
  const [logging, setLogging] = useState(false)
  const [viewId, setViewId] = useState('')
  const entry = index.rows.get(viewId)
  const [decisionId, setDecisionId] = useState('')
  const decision = w.decisions.find((d) => d.id === decisionId)
  const [filter, setFilter] = useState<Filter>(() => routeFilter(w))
  const [savedId, setSavedId] = useState('')
  const [controlTarget, setControlTarget] = useState<string>()
  const blockers = exportBlockers(w, iso())
  const gap = questionGap(w)
  useEffect(() => {
    const restore = () => {
      setFilter(routeFilter(w))
      setSavedId('')
      setControlTarget(undefined)
    }
    window.addEventListener('hashchange', restore)
    return () => window.removeEventListener('hashchange', restore)
  }, [w])
  const [error, setError] = useState('')
  const [dialogError, setDialogError] = useState('')
  const [rerun, setRerun] = useState(false)
  const openView = (item: Evidence) => setViewId(item.id)
  const openEditor = (next: Editor) => {
    setViewId('')
    setSavedId('')
    setEditor(next)
  }
  const add = () => {
    if (w.setupRequired) navigate('evidence', {}, 'project')
    else openEditor({ mode: 'new' })
  }
  const openFinding = (f: Finding) => {
    setLogging(false)
    setFinding(f)
  }
  const reviewer = data.user.role !== 'analyst',
    analyst = data.user.role !== 'reviewer',
    owner = data.user.role === 'owner'
  const billingPreview = useBillingPreview(owner ? data.user.name : undefined)
  const close = () => {
    setPanel(undefined)
    setDialogError('')
  }
  const openCreate = () => {
    setDialogError('')
    setPanel('create')
  }
  // Move focus in the navigation commit. A later animation frame can steal
  // it from a control the user has already reached on the new screen.
  const focusMain = useRef(false)
  useLayoutEffect(() => {
    if (!focusMain.current) return
    focusMain.current = false
    document.getElementById('main-content')?.focus({ preventScroll: true })
  })
  const navigate = (next: Tab, filters: Filter = {}, target?: string) => {
    close()
    setError('')
    setEditor(undefined)
    setFilter(filters)
    setSavedId('')
    setControlTarget(target)
    focusMain.current = true
    go(next, filters)
  }
  const closeFinding = () => {
    setFinding(undefined)
    setLogging(false)
  }
  const shared = { data, act, busy, index }
  const stale = w.sources.filter(
    (s) =>
      s.enabled &&
      s.provider !== 'manual' &&
      (s.lastError || !s.lastSuccess || Date.now() - Date.parse(s.lastSuccess) > 2 * 86400000),
  )
  useLayoutEffect(() => {
    setFinding(undefined)
    setDecisionId('')
    setViewId('')
    setPanel(undefined)
    setError('')
  }, [tab])
  const simple = (name: string) => {
    setError('')
    act(name).catch((e) => setError(e.message))
  }
  const confirm = async (name: string, payload?: Record<string, unknown>) => {
    setDialogError('')
    try {
      await act(name, payload)
      close()
    } catch (e) {
      setDialogError((e as Error).message)
    }
  }
  const exportBrief = async () => {
    setError('')
    try {
      const { markdown } = await act('export')
      if (!markdown) throw Error('The export was empty. Regenerate the brief and try again.')
      const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }))
      const a = document.createElement('a')
      a.href = url
      a.download =
        p.name.replace(/[^a-z0-9-]+/gi, '-') +
        '-brief-r' +
        w.revision +
        '-' +
        new Date().toISOString().replace(/[:.]/g, '-') +
        '.md'
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 7500)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const subtitle = {
    brief: 'Competitors, product insights and website changes.',
    report: p.question || 'Turn customer feedback into your next product decision.',
    evidence: w.setupRequired
      ? 'Choose a market and research question before importing feedback.'
      : 'Customer feedback and the observations behind each finding.',
    decisions: 'What you chose, what shipped and what happened next.',
    watchlist: 'Who you compete with, what they offer and what changed.',
    sources: 'Website monitoring and customer feedback feeds.',
    settings: 'Workspace details, access and advanced tools.',
    pricing: 'Monthly plans for founders, product teams and app studios.',
  }[tab]
  // The website-research dashboard already names the product, so its header stays minimal.
  const compactHeader = tab === 'brief' && !!w.discovery
  const group = groups.find((g) => g.tabs.includes(tab))?.label
  function navItem(key: Tab) {
    const item = nav[key],
      Icon = item.icon
    return (
      <button
        className="nav-item"
        key={key}
        aria-current={tab === key ? 'page' : undefined}
        onClick={() => navigate(key)}
      >
        <Icon size={17} />
        {item.key}
        {key === 'evidence' && !w.setupRequired && <NavCount value={w.evidence.length} />}
        {key === 'watchlist' && !!(w.discovery?.competitors.length ?? w.product.competitors.length) && (
          <NavCount value={w.discovery?.competitors.length ?? w.product.competitors.length} />
        )}
        {key === 'decisions' && !!w.decisions.length && <NavCount value={w.decisions.length} />}
        {key === 'sources' && !!stale.length && (
          <>
            <span className="sr-only">, </span>
            <AlertTriangle aria-label="Coverage issue" size={14} className="warn-icon" />
          </>
        )}
      </button>
    )
  }
  function sidebar() {
    return (
      <>
        <button
          className="workspace-switch"
          aria-haspopup="dialog"
          onClick={() => setPanel('switch')}
          disabled={busy}
          aria-label={'Switch workspace, ' + p.name + (w.demo ? ' Sample data' : ' Private workspace')}
        >
          <Badge name={p.name} company />
          <span className="workspace-label">
            <b>{p.name}</b> <small>{w.demo ? 'Sample data' : 'Private workspace'}</small>
          </span>
          <ChevronsUpDown size={15} />
        </button>
        <nav className="nav-list" aria-label="Studio">
          {groups.map(({ label, tabs }) => (
            <Fragment key={label}>
              <div className="eyebrow">{label}</div>
              {tabs.map(navItem)}
            </Fragment>
          ))}
          {owner && (
            <button
              className="nav-item"
              disabled={busy}
              aria-haspopup="dialog"
              onClick={() => setPanel('portfolio')}
            >
              <Folders size={17} /> Studio portfolio
            </button>
          )}
        </nav>
        <div className="rail-footer">
          {w.demo && (
            <div className="sample-block">
              <span className="row">
                <FlaskConical size={14} /> Sample workspace
              </span>
              <p>Fictional feedback for testing the studio.</p>
              {owner && (
                <button className="text-action" onClick={openCreate}>
                  <Plus size={14} /> New workspace
                </button>
              )}
            </div>
          )}
          <div className="profile">
            <Badge name={data.user.name} />
            <span>
              <b>{data.user.name}</b>
              <small>{data.user.local ? 'Local access' : data.user.role}</small>
            </span>
            <button
              className="btn icon quiet"
              title="Sign out"
              aria-label="Sign out"
              onClick={() => setPanel('logout')}
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </>
    )
  }
  return (
    <div className="studio">
      <a
        href="#main-content"
        className="skip-link"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('main-content')?.focus()
        }}
      >
        Skip to content
      </a>
      <aside className="rail">
        <Brand inverse />
        {sidebar()}
      </aside>
      <header className="mobile-nav">
        <button
          className="btn icon quiet"
          aria-label="Open navigation"
          aria-expanded={panel === 'menu'}
          aria-haspopup="dialog"
          onClick={() => setPanel('menu')}
        >
          <Menu size={20} />
        </button>
        <Brand />
        <button className="mobile-switch" aria-haspopup="dialog" onClick={() => setPanel('switch')}>
          <span className="sr-only">Switch workspace, </span>
          <Badge name={p.name} company />
          <span>{p.name}</span>
          {w.demo && <Chip label="Sample" />}
          <ChevronsUpDown size={14} />
        </button>
      </header>
      <main id="main-content" tabIndex={-1} className="main">
        <div className="content">
          <header className={compactHeader ? 'content-header compact' : 'content-header'}>
            <div className="heading">
              {!compactHeader && (
                <div className="page-context">
                  <b>{p.name}</b>
                  {w.demo && <span>· Sample workspace</span>}
                  <ChevronRight size={13} />
                  <span>{group}</span>
                </div>
              )}
              <div className="row">
                <h1>{nav[tab].key}</h1>
                {tab === 'report' && !!w.analysis && (
                  <Chip
                    tone={w.approved ? 'positive' : 'neutral'}
                    label={w.approved ? 'Approved' : 'Draft'}
                  />
                )}
              </div>
              {!compactHeader && <p>{subtitle}</p>}
            </div>
            {tab === 'brief' && billingPreview?.current && (
              <button type="button" className="btn primary" onClick={() => navigate('pricing')}>Buy credits</button>
            )}
            {tab === 'report' && !!w.evidence.length && (
              <div className="row toolbar">
                {analyst && (
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={() => (w.approved ? setRerun(true) : simple('analyze'))}
                  >
                    <RefreshCw className={pending === 'analyze' ? 'spin' : ''} size={15} />
                    {pending === 'analyze' ? 'Analyzing…' : 'Run analysis'}
                  </button>
                )}
                {reviewer &&
                  !!w.analysis?.findings.length &&
                  (w.approved ? (
                    <button
                      disabled={busy || !!blockers.length}
                      className="btn primary"
                      onClick={exportBrief}
                    >
                      <Download size={15} />
                      Export brief
                    </button>
                  ) : (
                    <button className="btn primary" disabled={busy} onClick={() => setPanel('approve')}>
                      <Check size={15} />
                      Approve brief
                    </button>
                  ))}
              </div>
            )}
            {tab === 'evidence' && !w.setupRequired && analyst && w.evidence.length > 0 && (
              <button className="btn primary" onClick={add}>
                <Plus size={16} />
                Add evidence
              </button>
            )}
          </header>
          <ErrorText message={error} />
          {tab !== 'evidence' && savedId && (
            <EvidenceSaveNotice
              data={data}
              index={index}
              savedId={savedId}
              openDecision={(d) => setDecisionId(d.id)}
            />
          )}
          {w.analysisError && tab !== 'report' && <ErrorText message={w.analysisError} />}
          {tab === 'report' && !!stale.length && (
            <div className="warning">
              <AlertTriangle size={16} />
              <span>
                {formatCount(stale.length, 'source')} with missing or stale coverage. Interpret changes
                cautiously.
              </span>
              <button className="text-action" onClick={() => navigate('sources')}>
                Review sources
              </button>
            </div>
          )}
          {tab === 'report' && reviewer && !!w.analysis?.findings.length && !!blockers.length && (
            <div className="warning">
              <LockKeyhole size={16} />
              <span>
                In-app review only. Download restricted by {blockers.map((s) => s.name).join(', ')}.{' '}
                {owner
                  ? 'Policy changes require a new review.'
                  : 'Contact your studio owner about permissions.'}
              </span>
              {owner && (
                <button className="text-action" onClick={() => navigate('sources', {}, blockers[0].id)}>
                  Review policy
                </button>
              )}
            </div>
          )}
          {tab === 'report' && w.approved && (
            <div className="approved">
              <CheckCircle2 size={15} /> Approved by {w.approved.by} · {formatDate(w.approved.at, true, true)}
            </div>
          )}
          {tab === 'brief' && (
            <Overview
              data={data}
              act={act}
              busy={busy}
              openReport={() => navigate('report')}
              openEvidence={() => navigate('evidence', {}, w.setupRequired ? 'project' : undefined)}
              openSources={() => navigate('sources')}
              openCompetitors={() => navigate('watchlist')}
              openWatch={() =>
                w.setupRequired ? navigate('evidence', {}, 'project') : navigate('watchlist')
              }
              add={add}
            />
          )}
          {tab === 'report' && (
            <Brief
              data={data}
              act={act}
              busy={busy}
              index={index}
              view={openView}
              openInbox={(product) => navigate('evidence', { product })}
              review={() => navigate('evidence', { tone: 'review' })}
              add={add}
              openFinding={openFinding}
              openWatch={(edit) =>
                w.setupRequired
                  ? navigate('evidence', {}, 'project')
                  : navigate('watchlist', {}, edit && analyst ? 'project' : undefined)
              }
            />
          )}
          {tab === 'evidence' && w.setupRequired && (
            <ResearchSetup data={data} act={act} busy={busy} focus={controlTarget === 'project'} />
          )}
          {tab === 'evidence' && !w.setupRequired && (
            <Inbox
              data={data}
              index={index}
              filter={filter}
              savedId={savedId}
              openDecision={(d) => setDecisionId(d.id)}
              setFilter={(next) => {
                setSavedId('')
                setFilter(next)
                writeRoute('evidence', w.id, next, true)
              }}
              view={openView}
              add={add}
            />
          )}
          {tab === 'decisions' && (
            <Decisions data={data} open={(d) => setDecisionId(d.id)} goBrief={() => navigate('report')} />
          )}
          {tab === 'pricing' && <Pricing interactive preview={billingPreview} />}
          {tab === 'watchlist' && (
            <Competitors
              data={data}
              act={act}
              busy={busy}
              openOverview={() => navigate('brief')}
              openEvidence={(product) =>
                w.setupRequired
                  ? navigate('evidence', {}, 'project')
                  : navigate('evidence', product ? { product } : {})
              }
              openSources={() => navigate('sources')}
            />
          )}
          {(tab === 'watchlist' || tab === 'sources' || tab === 'settings') && (
            <Control
              key={tab}
              tab={tab}
              data={data}
              act={act}
              busy={busy}
              target={controlTarget}
              importNotes={() => {
                if (w.setupRequired) {
                  navigate('evidence', {}, 'project')
                  return
                }
                navigate('evidence')
                setEditor({ mode: 'new' })
              }}
            />
          )}
        </div>
      </main>
      {panel === 'menu' && (
        <Modal title="Navigation" close={close} sheet>
          <div className="mobile-menu">{sidebar()}</div>
        </Modal>
      )}
      {owner && panel === 'portfolio' && (
        <Portfolio
          data={data}
          close={close}
          busy={busy}
          error={dialogError}
          select={(id) => confirm('select', { id })}
          create={openCreate}
        />
      )}
      {panel === 'switch' && (
        <Modal title="Switch workspace" close={close} busy={busy}>
          <div className="stack">
            <div className="switch-list">
              {data.workspaces.map((ws) => (
                <button
                  disabled={busy}
                  key={ws.id}
                  className="switch-row"
                  aria-current={ws.id === w.id || undefined}
                  onClick={() => (ws.id === w.id ? close() : confirm('select', { id: ws.id }))}
                >
                  <Badge name={ws.name} />
                  <span>{ws.name}</span>
                  {ws.demo && <Chip label="Sample" />}
                  {ws.id === w.id && <Check size={16} />}
                </button>
              ))}
            </div>
            <ErrorText message={dialogError} />
            {owner && (
              <div className="switch-actions">
                <button className="btn primary" onClick={openCreate}>
                  <Plus size={16} />
                  New workspace
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}
      {panel === 'create' && (
        <CreateWorkspace
          busy={busy}
          pending={pending}
          error={dialogError}
          close={close}
          submit={(action, payload) => void confirm(action, payload)}
        />
      )}
      {panel === 'approve' && (
        <Modal title="Approve this brief?" overline={p.name} close={close} busy={busy}>
          <div className="stack">
            <p>
              This records your review of {formatCount(w.analysis?.findings.length ?? 0, 'finding')} and the
              current evidence. Verify citations and positive experiences first. New evidence requires another
              review.
            </p>
            <p className="muted">
              {blockers.length
                ? 'In-app approval only. Download restricted by ' +
                  blockers.map((s) => s.name).join(', ') +
                  '.'
                : 'Download includes all ' +
                  formatCount(w.analysis?.findings.length ?? 0, 'finding') +
                  ' with selected quotes.' +
                  (w.demo ? ' Fictional sample.' : '')}
              {gap && ' ' + gap}
            </p>
            <ErrorText message={dialogError} />
            <div className="form-actions">
              <button className="btn" onClick={close} disabled={busy}>
                Cancel
              </button>
              <button className="btn primary" disabled={busy} onClick={() => confirm('approve')}>
                Confirm approval
              </button>
            </div>
          </div>
        </Modal>
      )}
      {panel === 'logout' && (
        <Modal title="Sign out of the studio?" close={close} busy={busy}>
          <ErrorText message={dialogError} />
          <div className="form-actions">
            <button className="btn" onClick={close} disabled={busy}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy} onClick={() => confirm('logout')}>
              Sign out
            </button>
          </div>
        </Modal>
      )}
      {rerun && (
        <Modal title="Replace the approved brief?" close={() => setRerun(false)}>
          <div className="stack">
            <p>A new analysis returns this brief to draft. Logged decisions stay in the decision log.</p>
            <div className="form-actions">
              <button className="btn" onClick={() => setRerun(false)}>
                Cancel
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  setRerun(false)
                  simple('analyze')
                }}
              >
                Run analysis
              </button>
            </div>
          </div>
        </Modal>
      )}
      {decision && (
        <DecisionDetail
          {...shared}
          decision={decision}
          reviewFinding={(f) => {
            setDecisionId('')
            openFinding(f)
          }}
          close={() => setDecisionId('')}
          view={openView}
        />
      )}
      {finding && !logging && (
        <FindingDialog
          data={data}
          index={index}
          finding={finding}
          close={closeFinding}
          view={openView}
          decide={() => setLogging(true)}
        />
      )}
      {finding && logging && (
        <LogDecision
          {...shared}
          finding={finding}
          close={() => setLogging(false)}
          saved={() => {
            closeFinding()
            navigate('decisions')
          }}
        />
      )}
      {entry && (
        <Modal title="Evidence detail" overline={w.demo ? 'Sample data' : p.name} close={() => setViewId('')}>
          <EvidenceDetails data={data} index={index} entry={entry} openEditor={openEditor} />
        </Modal>
      )}
      {editor && (
        <EvidenceEditor
          {...shared}
          editor={editor}
          saved={setSavedId}
          close={() => {
            setEditor(undefined)
            if (editor.mode !== 'new') {
              closeFinding()
              setDecisionId('')
            }
          }}
        />
      )}
    </div>
  )
}
