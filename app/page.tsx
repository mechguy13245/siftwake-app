'use client'
import { useEffect, useLayoutEffect, useState, useMemo, useRef, type FormEvent } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronsUpDown,
  Database,
  Download,
  Files,
  Folders,
  FlaskConical,
  Focus,
  Layers,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  LockKeyhole,
  Menu,
  Plus,
  RefreshCw,
  Settings2,
  Tags,
  X,
} from 'lucide-react'
import type { Snapshot, Act, Evidence, Finding, ControlProps } from '../lib/types'
import { exportBlockers, questionGap } from '../lib/brief'
import { CountryField } from '../components/CountryField'
import { Control } from '../components/Control'
import { Portfolio } from '../components/Portfolio'
import { Pricing } from '../components/Pricing'
import { AccountAuth, AuthShell } from '../components/AccountAuth'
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
import { Discovery } from '../components/Discovery'
import { Overview } from '../components/Overview'
import { ResearchProgress } from '../components/ResearchProgress'
import { organize } from '../components/analysisView'
import { Brand, Badge, Chip, ErrorText, Modal, iso, formatCount, formatDate } from '../components/ui'

const nav = {
  brief: { key: 'Overview', icon: LayoutDashboard },
  report: { key: 'Decision brief', icon: Layers },
  evidence: { key: 'Evidence', icon: Files },
  decisions: { key: 'Decisions', icon: BookOpenCheck },
  watchlist: { key: 'Watchlist', icon: Focus },
  sources: { key: 'Sources', icon: Database },
  settings: { key: 'Settings', icon: Settings2 },
  pricing: { key: 'Pricing', icon: Tags },
}
type Tab = keyof typeof nav
const order = Object.keys(nav) as Tab[]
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

export default function Page() {
  const [data, setData] = useState<Snapshot>()
  const [loading, setLoading] = useState(true)
  const [problem, setProblem] = useState('')
  const [local, setLocal] = useState(false)
  const [pending, setPending] = useState('')
  const lock = useRef(false)
  const [notice, setNotice] = useState('')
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
          return
        }
        if (!response.ok || (!r.data && !('workspace' in r)))
          throw Error(r.error || 'Could not open the workspace.')
        const snapshot = r.data ?? (r as unknown as Snapshot)
        opened.current = snapshot.workspace.id
        if (!snapshot.workspaces.some((ws) => ws.id === storedWorkspace())) rememberWorkspace()
        else if (active) rememberWorkspace(snapshot.workspace.id)
        const initialTab =
          snapshot.workspace.setupRequired && !snapshot.workspace.discovery ? 'watchlist' : currentTab()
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
    if (notice) {
      const timer = setTimeout(() => setNotice(''), 4600)
      return () => clearTimeout(timer)
    }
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
    setNotice('')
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
        go(r.data?.workspace.setupRequired && !r.data.workspace.discovery ? 'watchlist' : 'brief')
      if ((action === 'login' || action === 'local') && r.data)
        go(
          r.data.workspace.setupRequired && !r.data.workspace.discovery ? 'watchlist' : currentTab(),
          routeFilter(r.data.workspace),
        )
      if (r.data?.workspace.analysisError) setNotice(r.data.workspace.analysisError)
      else if (r.message || successes[action]) setNotice(r.message || successes[action])
      return r
    } catch (e) {
      throw e instanceof TypeError ? Error('Could not reach the studio. Check the connection and retry.') : e
    } finally {
      lock.current = false
      setPending('')
    }
  }
  if (loading || problem)
    return (
      <main className="gate">
        <Brand />
        {problem ? (
          <>
            <ErrorText message={problem} />
            <button className="btn" onClick={() => location.reload()}>
              Retry
            </button>
          </>
        ) : (
          <span className="row muted" role="status">
            <LoaderCircle size={15} className="spin" /> Opening research workspace…
          </span>
        )}
      </main>
    )
  if (!data) return <Login local={local} act={act} busy={!!pending} />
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
      {notice && (
        <div role="status" className="toast">
          <CheckCircle2 size={16} />
          {notice}
          <button aria-label="Dismiss message" onClick={() => setNotice('')}>
            <X size={15} />
          </button>
        </div>
      )}
    </>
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
  const [createWebsite, setCreateWebsite] = useState('')
  const [createCountry, setCreateCountry] = useState<string>()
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
    if (w.setupRequired) navigate('watchlist', {}, 'project')
    else openEditor({ mode: 'new' })
  }
  const openFinding = (f: Finding) => {
    setLogging(false)
    setFinding(f)
  }
  const reviewer = data.user.role !== 'analyst',
    analyst = data.user.role !== 'reviewer',
    owner = data.user.role === 'owner'
  const close = () => {
    setPanel(undefined)
    setDialogError('')
    setCreateWebsite('')
    setCreateCountry(undefined)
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
    if (
      w.setupRequired &&
      !['brief', 'report', 'watchlist', 'settings', 'pricing'].includes(next) &&
      !(next === 'sources' && w.discovery)
    ) {
      next = 'watchlist'
      target = 'project'
    }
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
  const create = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const website = String(form.get('website') ?? '').trim()
    confirm(website ? 'discoverCreate' : 'create', {
      ...(website ? { url: website } : {}),
      name: form.get('name'),
      country: String(form.get('country')).trim().toUpperCase(),
      question: form.get('question'),
    })
  }
  const subtitle = {
    brief: 'Your competitors, product insights and website updates.',
    report: p.question || 'Turn customer feedback into your next product decision.',
    evidence: 'Inspect original feedback and the observations behind each finding.',
    decisions: 'Track what you chose, what shipped and what happened next.',
    watchlist: 'Your comparison scope and customer research focus.',
    sources: 'See what is monitored and connect customer feedback.',
    settings: 'Manage access to this research workspace.',
    pricing: 'Monthly plans for founders, product teams and app studios.',
  }[tab]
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
        {key === 'evidence' && <span className="nav-count">{w.evidence.length}</span>}
        {key === 'decisions' && !!w.decisions.length && (
          <span className="nav-count">{w.decisions.length}</span>
        )}
        {key === 'sources' && !!stale.length && (
          <AlertTriangle aria-label="Coverage issue" size={14} className="warn-icon" />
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
          <div className="eyebrow">Intelligence</div>
          {navItem('brief')}
          <div className="eyebrow">Customer research</div>
          {(['report', 'evidence', 'decisions', 'watchlist'] as Tab[]).map(navItem)}
          <div className="eyebrow">Workspace</div>
          {(['sources', 'settings', 'pricing'] as Tab[]).map(navItem)}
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
                <button className="text-action" onClick={() => setPanel('create')}>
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
      <div className="mobile-nav">
        <button
          className="btn icon"
          aria-label="Open navigation"
          aria-expanded={panel === 'menu'}
          aria-haspopup="dialog"
          onClick={() => setPanel('menu')}
        >
          <Menu size={18} />
        </button>
        <Brand />
        <button
          className="mobile-switch"
          aria-label={'Switch workspace, ' + p.name + (w.demo ? ' · Sample' : '')}
          aria-haspopup="dialog"
          onClick={() => setPanel('switch')}
        >
          <span>
            {p.name}
            {w.demo ? ' · Sample' : ''}
          </span>{' '}
          <ChevronsUpDown size={14} />
        </button>
      </div>
      <main id="main-content" tabIndex={-1} className="main">
        <div className="content">
          <header className="content-header">
            <div className="heading">
              {tab !== 'brief' && (
                <div className="page-context">
                  {p.name}
                  {w.demo && ' · Sample workspace'}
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
              <p>{subtitle}</p>
            </div>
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
            {tab === 'evidence' && analyst && w.evidence.length > 0 && (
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
              openEvidence={() =>
                navigate(
                  w.setupRequired ? 'watchlist' : 'evidence',
                  {},
                  w.setupRequired ? 'project' : undefined,
                )
              }
              openSources={() => navigate('sources')}
              openWatch={() => navigate('watchlist', {}, w.setupRequired ? 'project' : undefined)}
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
              openWatch={(edit) => navigate('watchlist', {}, edit && analyst ? 'project' : undefined)}
            />
          )}
          {tab === 'evidence' && (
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
          {tab === 'pricing' && <Pricing interactive />}
          {tab === 'watchlist' && w.setupRequired && !w.discovery && !w.demo && (
            <Discovery data={data} act={act} busy={busy} heading="Start with your website" />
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
                  navigate('watchlist', {}, 'project')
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
        <Modal title="Navigation" close={close}>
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
        />
      )}
      {panel === 'switch' && (
        <Modal title="Switch workspace" close={close} busy={busy}>
          <div className="stack">
            <div>
              {data.workspaces.map((ws) => (
                <button
                  disabled={busy}
                  key={ws.id}
                  className="switch-row"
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
              <button
                className="btn primary"
                onClick={() => {
                  setDialogError('')
                  setPanel('create')
                }}
              >
                <Plus size={16} />
                New workspace
              </button>
            )}
          </div>
        </Modal>
      )}
      {panel === 'create' && (
        <Modal title="New workspace" close={close} busy={busy}>
          <form onSubmit={create}>
            <fieldset
              disabled={busy}
              hidden={pending === 'discoverCreate'}
              style={pending === 'discoverCreate' ? { display: 'none' } : undefined}
              className="stack"
              onChange={(event) => {
                const input = event.target
                if (input instanceof HTMLInputElement && input.name === 'country')
                  setCreateCountry(input.value)
              }}
            >
              <p className="muted">Enter your website. Get a competitor landscape you can keep watching.</p>
              <label className="field">
                Website
                <input
                  name="website"
                  inputMode="url"
                  autoComplete="url"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={2048}
                  placeholder="your-product.com"
                  data-first
                  value={createWebsite}
                  onChange={(event) => setCreateWebsite(event.target.value)}
                />
              </label>
              <label className="field">
                Product name
                <input
                  required={!createWebsite.trim()}
                  name="name"
                  maxLength={70}
                  placeholder={createWebsite.trim() ? 'Optional — discovered from your website' : undefined}
                />
              </label>
              <CountryField
                key={createWebsite.trim() ? 'website' : 'manual'}
                required={!createWebsite.trim()}
                defaultValue={createCountry ?? (createWebsite.trim() ? '' : 'US')}
              />
              <label className="field">
                Decision question
                <textarea
                  required={!createWebsite.trim()}
                  name="question"
                  maxLength={300}
                  rows={3}
                  placeholder={
                    createWebsite.trim()
                      ? 'Optional — what do you want to learn?'
                      : 'Which problem should we solve next?'
                  }
                />
              </label>
              <ErrorText message={dialogError} />
              <div className="form-actions">
                <button type="button" className="btn" onClick={close}>
                  Cancel
                </button>
                <button className="btn primary">Create workspace</button>
              </div>
            </fieldset>
            {pending === 'discoverCreate' && <ResearchProgress url={createWebsite} />}
          </form>
        </Modal>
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
