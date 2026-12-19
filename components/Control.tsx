'use client'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowUpRight,
  ClipboardCheck,
  Copy,
  Database,
  FileCheck,
  FileText,
  Globe2,
  KeyRound,
  LockKeyhole,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Radar,
  Rss,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react'
import { gnomePolicy, gnomeProduct } from '@/lib/gnome'
import type { ControlProps, Product, Provider, Source, Act } from '@/lib/types'
import { Badge, ErrorText, formatCount, formatDate, iso, Modal, WebLink } from './ui'
import { CountryField } from './CountryField'
import { Comparison } from './Comparison'
import { Evaluations } from './Evaluations'
import { Rehearsal } from './Rehearsal'
import './control.css'

type View =
  | { type: 'feed' | 'invite' | 'project' }
  | { type: 'policy' | 'disconnect'; source: Source }
  | { type: 'revoke'; id: string; name: string }
const providers: Record<Provider, string> = {
  manual: 'Notes & CSV',
  apple: 'App Store Connect',
  play: 'Google Play',
  reddit: 'Reddit',
  licensed: 'Licensed feed',
  gnome: 'GNOME Discourse (RSS)',
}
const coverageNames = {
  active: 'Available',
  partial: 'Limited coverage',
  'not-connected': 'Not connected',
  blocked: 'Unavailable',
}
const instructions: Partial<Record<Provider, string>> = {
  apple: 'APP_ID, KEY_ID, ISSUER_ID and PRIVATE_KEY for an app you manage.',
  play: 'PACKAGE, CLIENT_EMAIL and PRIVATE_KEY for a publisher account you manage.',
  reddit:
    'CLIENT_ID, CLIENT_SECRET, USER_AGENT, QUERY and APPROVED=yes. Written commercial approval required.',
  licensed: 'URL and TOKEN for your contracted HTTPS feed. It must support updates and removals.',
}
function form(e: FormEvent<HTMLFormElement>) {
  e.preventDefault()
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
}
function Panel({ title, tools, children }: { title: string; tools?: ReactNode; children: ReactNode }) {
  return (
    <section className="panel ctrl-panel">
      <div className="ctrl-top">
        <h2>{title}</h2>
        {tools}
      </div>
      {children}
    </section>
  )
}
function ProjectForm({
  product,
  locked,
  busy,
  save,
}: {
  product: Product
  locked: boolean
  busy: boolean
  save: (v: Product) => void
}) {
  const [rivals, set] = useState(product.competitors)
  return (
    <form
      onSubmit={(e) => {
        const f = form(e)
        save({
          ...product,
          name: f.name,
          question: f.question,
          due: f.due,
          country: f.country,
          options: f.options,
          competitors: rivals.map((r) => ({ ...r, url: r.url || undefined })),
        })
      }}
    >
      <fieldset className="stack" disabled={busy}>
        <div className="form-grid">
          <label className="field">
            Product name
            <input required name="name" readOnly={locked} defaultValue={product.name} maxLength={70} />
          </label>
          <CountryField label="Market code" defaultValue={product.country} />
        </div>
        <label className="field">
          Research question
          <textarea required rows={2} name="question" defaultValue={product.question} maxLength={300} />
        </label>
        <label className="field">
          Options to compare
          <textarea name="options" rows={2} defaultValue={product.options} maxLength={1200} />
        </label>
        <label className="field">
          Decision due
          <input type="date" name="due" required defaultValue={product.due} />
        </label>
        <div className="ctrl-top">
          <b>Competitors</b>
          <button type="button" className="btn small" onClick={() => set([...rivals, { name: '', job: '' }])}>
            <Plus size={15} /> Add competitor
          </button>
        </div>
        {rivals.map((r, i) => (
          <div key={i} className="ctrl-rival">
            <div className="ctrl-top">
              <input
                aria-label={'Competitor ' + (i + 1)}
                maxLength={70}
                required
                placeholder="Product name"
                value={r.name}
                onChange={(e) => set(rivals.map((x, j) => (i === j ? { ...r, name: e.target.value } : x)))}
              />
              <button
                className="btn icon"
                type="button"
                aria-label={'Remove competitor ' + (i + 1)}
                onClick={() => set(rivals.filter((_, j) => i !== j))}
              >
                <X size={15} />
              </button>
            </div>
            <input
              aria-label={'Task ' + (i + 1)}
              maxLength={240}
              placeholder="Task to compare"
              value={r.job}
              onChange={(e) => set(rivals.map((x, j) => (i === j ? { ...r, job: e.target.value } : x)))}
            />
            <input
              aria-label={'Website ' + (i + 1)}
              type="url"
              pattern="https://.*"
              maxLength={500}
              placeholder="Website (https://…)"
              value={r.url || ''}
              onChange={(e) => set(rivals.map((x, j) => (i === j ? { ...r, url: e.target.value } : x)))}
            />
          </div>
        ))}
        <button className="btn primary">Save watchlist</button>
      </fieldset>
    </form>
  )
}
function GnomeNotice({ tag }: { tag?: string }) {
  return (
    <>
      <p>
        Each sync reads a rolling sample of up to 30 public support topics from{' '}
        <WebLink url={'https://discourse.gnome.org/' + (tag ? 'tag/' + tag : '')}>GNOME Discourse</WebLink>{' '}
        via RSS. Country is unknown. Topics that leave the feed are removed on the next successful sync.
      </p>
      <p>
        Excerpts stay in the app and are edited for privacy and brevity. Each linked topic credits its author.{' '}
        <WebLink url="https://discourse.gnome.org/tos">Terms of service</WebLink> ·{' '}
        <WebLink url="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</WebLink>
      </p>
    </>
  )
}
function FeedPolicy({ source: s, gnomeName }: { source?: Source; gnomeName?: string }) {
  return (
    <>
      <label className="field">
        Source name
        <input
          name="name"
          defaultValue={s?.name || (gnomeName ? gnomeName + ' support topics' : '')}
          maxLength={70}
          required
          placeholder="Studio reviews"
        />
      </label>
      <label className="field">
        Agreement or permission reference
        <input
          required
          name="policy"
          readOnly={!!gnomeName}
          defaultValue={gnomeName ? gnomePolicy : s?.policy}
          minLength={3}
          maxLength={250}
          placeholder="Internal reference only, no credentials"
        />
      </label>
      <div className="form-grid">
        <label className="field">
          Retention in days{gnomeName && ' (max 180)'}
          <input
            type="number"
            min={1}
            max={gnomeName ? 180 : 365}
            required
            name="retentionDays"
            defaultValue={s?.retentionDays || (gnomeName ? 180 : 30)}
          />
        </label>
        <label className="field">
          Authorized through
          <input
            type="date"
            name="expires"
            min={iso()}
            required
            defaultValue={s?.expires || iso(gnomeName ? 180 : 90)}
          />
        </label>
      </div>
      <label className="ctrl-check">
        <input name="authorized" required type="checkbox" />
        {gnomeName
          ? 'I confirm permission to collect ' +
            gnomeName +
            ' topics under these terms, store excerpts for the selected period and use them for local AI analysis and internal reporting.'
          : 'I confirm rights for this product, market, storage period, local AI analysis and internal reporting, including excerpts.'}
      </label>
      {!gnomeName && (
        <label className="ctrl-check">
          <input name="exportAllowed" type="checkbox" defaultChecked={s?.exportAllowed} />
          The agreement also permits downloading reports with source excerpts.
        </label>
      )}
      {s && (
        <p className="footnote muted">
          Saving returns the brief to draft for review. Shorter retention can permanently remove records and
          invalidate decisions. Extending a policy only affects new imports.
        </p>
      )}
      <button className="btn primary">{s ? 'Save policy' : 'Add source'}</button>
    </>
  )
}
function FeedForm({
  w,
  source: s,
  busy,
  save,
  editWatchlist,
}: {
  w: ControlProps['data']['workspace']
  source?: Source
  busy: boolean
  save: (p: Record<string, unknown>) => void
  editWatchlist: () => void
}) {
  const [provider, setProvider] = useState<Provider>(s?.provider || 'apple')
  const [prefix, setPrefix] = useState('')
  const [selected, setSelected] = useState(s?.product || w.product.name)
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  const products = [w.product.name, ...w.product.competitors.map((r) => r.name)]
  const supported = products.filter((name) => gnomeProduct(name))
  const choices =
    provider === 'gnome' ? supported : ['reddit', 'licensed'].includes(provider) ? products : [w.product.name]
  const gnome = provider === 'gnome' ? gnomeProduct(selected) : undefined
  const examplePrefix = ('APP_' + provider).toUpperCase()
  const setup = [
    'Please configure ' + providers[provider] + ' for ' + selected + ' in ' + w.product.name + '.',
    'Use server-side credentials only. Prefix the following variables with ' +
      (prefix || examplePrefix) +
      '_.',
    instructions[provider],
    (prefix || examplePrefix) + '_WORKSPACE=' + w.id,
    (prefix || examplePrefix) + '_PROVIDER=' + provider,
    'Confirm the agreement and coverage with the studio owner before enabling collection.',
  ].join('\n')
  async function copySetup() {
    try {
      await navigator.clipboard.writeText(setup)
      setCopied(true)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }
  return (
    <form
      onSubmit={(e) => {
        const f = form(e)
        if (provider === 'gnome' && !gnome) return
        save({
          ...f,
          id: s?.id,
          retentionDays: Number(f.retentionDays),
          authorized: !!f.authorized,
          exportAllowed: !!f.exportAllowed,
          complete: !!f.complete,
        })
      }}
    >
      <fieldset disabled={busy} className="stack">
        {!s && (
          <div className="form-grid">
            <label className="field">
              Provider
              <select
                value={provider}
                name="provider"
                onChange={(e) => {
                  const next = e.target.value as Provider
                  setProvider(next)
                  setSelected(next === 'gnome' ? supported[0] || '' : w.product.name)
                  setCopied(false)
                  setFailed(false)
                }}
              >
                {(['apple', 'play', 'licensed', 'reddit', 'gnome'] as const).map((k) => (
                  <option key={k} value={k}>
                    {providers[k]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Product
              <select
                key={provider}
                name="product"
                value={selected}
                disabled={!choices.length}
                onChange={(e) => {
                  setSelected(e.target.value)
                  setCopied(false)
                }}
              >
                {!choices.length && <option value="">None on watchlist</option>}
                {choices.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          </div>
        )}
        {provider === 'gnome' && (
          <div className="ctrl-hint">
            {gnome ? (
              <>
                <input type="hidden" name="configKey" value={gnome.key} />
                <GnomeNotice tag={gnome.tag} />
              </>
            ) : (
              <>
                <p>Add GIMP or Shotwell as a competitor on your watchlist, then return to Add source.</p>
                <button className="text-action" type="button" onClick={editWatchlist}>
                  <Pencil size={14} /> Edit watchlist
                </button>
              </>
            )}
          </div>
        )}
        {!s && provider !== 'gnome' && (
          <>
            <div className="ctrl-hint">
              {['apple', 'play'].includes(provider)
                ? 'Publisher access covers only your own app.'
                : provider === 'reddit'
                  ? 'Reddit monitoring needs written commercial approval.'
                  : 'This feed covers only products in your agreement.'}{' '}
              Ask an administrator to configure {selected} before collection can start. Agree on the same
              prefix below.
            </div>
            <details className="ctrl-disclosure" open>
              <summary>Administrator connection setup</summary>
              <div className="ctrl-disclosure-content stack">
                <label className="field">
                  Server environment prefix
                  <input
                    required
                    name="configKey"
                    pattern="[A-Z][A-Z0-9_]{0,63}"
                    maxLength={64}
                    placeholder={examplePrefix}
                    value={prefix}
                    onInvalid={(event) => {
                      event.currentTarget.closest('details')?.setAttribute('open', '')
                    }}
                    onChange={(e) => {
                      setPrefix(e.target.value.toUpperCase())
                      setCopied(false)
                    }}
                  />
                </label>
                <details className="ctrl-inline-details">
                  <summary>Connection instructions and setup note</summary>
                  <div className="ctrl-hint">
                    Keep credentials on the server. Prefix each variable with {prefix || examplePrefix}_. Set{' '}
                    {instructions[provider]}
                    <code>
                      {prefix || examplePrefix}_WORKSPACE={w.id}
                      <br />
                      {prefix || examplePrefix}_PROVIDER={provider}
                    </code>
                    <button className="text-action" type="button" onClick={copySetup}>
                      <Copy size={14} />
                      {copied ? 'Setup note copied' : 'Copy setup note for administrator'}
                    </button>
                    {failed && (
                      <textarea
                        aria-label="Setup note"
                        readOnly
                        value={setup}
                        rows={5}
                        onFocus={(e) => e.target.select()}
                      />
                    )}
                  </div>
                </details>
              </div>
            </details>
            {provider !== 'reddit' && (
              <label className="ctrl-check">
                <input type="checkbox" name="complete" />
                This source includes all written reviews in its coverage window.
              </label>
            )}
          </>
        )}
        {(provider !== 'gnome' || gnome) && (
          <FeedPolicy key={gnome?.key} source={s} gnomeName={gnome && selected} />
        )}
      </fieldset>
    </form>
  )
}
function access(s: Source, ready: boolean) {
  if (s.expires < iso()) return 'Expired'
  if (!ready) return 'Setup required'
  if (!s.enabled) return 'Paused'
  if (s.lastError) return 'Check feed'
  if (s.provider === 'manual') return 'Available'
  if (!s.lastSuccess) return 'Awaiting sync'
  return Date.now() - Date.parse(s.lastSuccess) > 172800000 ? 'Stale' : 'Current'
}
export function Control({
  data,
  act,
  busy,
  tab,
  target,
  importNotes,
}: ControlProps & { target?: string; importNotes: () => void }) {
  const setupForm = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if (target !== 'project' || !data.workspace.setupRequired || !setupForm.current) return
    setupForm.current.open = true
    setupForm.current.scrollIntoView({ block: 'start', behavior: 'instant' })
    setupForm.current.querySelector<HTMLInputElement>('input[name="country"]')?.focus({ preventScroll: true })
  }, [target, data.workspace.id, data.workspace.setupRequired])
  const [view, set] = useState<View | null>(() => {
      if (
        tab === 'watchlist' &&
        !data.workspace.setupRequired &&
        target === 'project' &&
        data.user.role !== 'reviewer'
      )
        return { type: 'project' }
      const source = data.workspace.sources.find((s) => s.id === target)
      return tab === 'sources' && data.user.role === 'owner' && source ? { type: 'policy', source } : null
    }),
    [error, setError] = useState(''),
    [secret, setSecret] = useState(''),
    [copied, copy] = useState(false)
  const w = data.workspace,
    p = w.product,
    owner = data.user.role === 'owner'
  const discovery = w.discovery
  const feedbackFeeds = w.sources.filter((source) => source.provider !== 'manual')
  const activeFeedbackFeeds = feedbackFeeds.filter(
    (source) => source.enabled && w.configStatus[source.id] && source.expires >= iso(),
  )
  const researchSetup = (
    <>
      <p>
        {discovery
          ? 'Website research works independently. Add a market and research question when you want to import customer feedback, compare themes or prepare a decision.'
          : 'Choose your product, market and research question before adding customer feedback or connecting a feed.'}
      </p>
      {data.user.role !== 'reviewer' ? (
        <ProjectForm
          product={p}
          locked={false}
          busy={busy}
          save={(product) => perform('product', { product })}
        />
      ) : (
        <p>Ask the workspace owner to complete customer research setup.</p>
      )}
    </>
  )
  function show(v: View | null) {
    setError('')
    set(v)
    setSecret('')
    copy(false)
  }
  async function perform(action: string, params: Parameters<Act>[1]) {
    setError('')
    try {
      const r = await act(action, params)
      if (r.key) setSecret(r.key)
      else show(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const labels = {
    project: 'Edit watchlist',
    feed: 'Add a source',
    policy: 'Source permissions',
    disconnect: 'Remove source data?',
    invite: 'Create an access key',
    revoke: 'Revoke access?',
  }
  return (
    <div className="controls">
      {!view && <ErrorText message={error} />}
      {tab === 'watchlist' && discovery && (
        <Panel
          title={'Competitors · ' + p.competitors.length}
          tools={
            <a className="btn small" href={'#brief?workspace=' + encodeURIComponent(w.id)}>
              <Radar size={15} aria-hidden /> View research
            </a>
          }
        >
          <div className="ctrl-summary">
            <span className="ctrl-icon">
              <Globe2 size={20} aria-hidden />
            </span>
            <div>
              <b>{discovery.profile.name}</b>
              <p>
                Website research · {formatCount(discovery.observations.length, 'observation')} ·{' '}
                {discovery.monitoring ? 'Monitoring enabled' : 'Monitoring paused'}
              </p>
            </div>
          </div>
          {p.competitors.length ? (
            <div className="ctrl-competitor-grid">
              {p.competitors.map((competitor) => {
                const match = discovery.competitors.find(
                  (item) => item.name.toLowerCase() === competitor.name.toLowerCase(),
                )
                const rows = w.evidence.filter(
                  (item) => item.product.toLowerCase() === competitor.name.toLowerCase(),
                )
                const recent = rows.find((item) => item.kind === 'release')
                return (
                  <article className="ctrl-competitor" key={competitor.name}>
                    <div className="ctrl-competitor-heading">
                      <Badge name={competitor.name} />
                      <div>
                        <h3>
                          {competitor.url ? (
                            <WebLink url={competitor.url}>{competitor.name}</WebLink>
                          ) : (
                            competitor.name
                          )}
                        </h3>
                        <span>
                          {match
                            ? match.relationship === 'direct'
                              ? 'Direct competitor'
                              : 'Adjacent product'
                            : 'Added to watchlist'}
                        </span>
                      </div>
                    </div>
                    <p>{competitor.job || match?.reason || 'No comparison notes added yet.'}</p>
                    {recent && (
                      <p>
                        Latest change · {formatDate(recent.date)} · {recent.text}
                      </p>
                    )}
                    <small>
                      {formatCount(
                        discovery.observations.filter(
                          (observation) =>
                            observation.product.toLowerCase() === competitor.name.toLowerCase(),
                        ).length,
                        'website observation',
                      )}{' '}
                      · {formatCount(rows.length, 'feedback record')}
                    </small>
                  </article>
                )
              })}
            </div>
          ) : (
            <p className="ctrl-body">
              No competitor matches are saved yet. Return to research to review coverage or try again.
            </p>
          )}
          <p className="ctrl-footnote">
            Website matches are AI suggestions. Review their sources in the research overview before using a
            match.
          </p>
        </Panel>
      )}
      {tab === 'watchlist' && w.setupRequired && (
        <Panel title={discovery ? 'Set up customer research' : 'Set up your research'}>
          <div className="ctrl-body">
            {discovery ? (
              <>
                <p>
                  Optional for website monitoring. Required before adding customer feedback or connecting a
                  feedback feed.
                </p>
                <details
                  ref={setupForm}
                  className="ctrl-disclosure ctrl-setup"
                  open={target === 'project' || undefined}
                >
                  <summary>Add customer research details</summary>
                  <div className="ctrl-disclosure-content stack">{researchSetup}</div>
                </details>
              </>
            ) : (
              researchSetup
            )}
          </div>
        </Panel>
      )}
      {tab === 'watchlist' && !w.setupRequired && (
        <>
          <Panel
            title="Research focus"
            tools={
              data.user.role !== 'reviewer' && (
                <button className="btn small" onClick={() => show({ type: 'project' })}>
                  <Pencil size={14} />
                  Edit watchlist
                </button>
              )
            }
          >
            <div className="ctrl-body">
              <span className="eyebrow">
                {p.country} · Decision due {formatDate(p.due)}
              </span>
              <h3>{p.question}</h3>
              {p.options && <p>{p.options}</p>}
            </div>
          </Panel>
          <Comparison data={data} />
          {!discovery && (
            <Panel title={'Competitors · ' + p.competitors.length}>
              {p.competitors.map((r) => {
                const rows = w.evidence.filter((e) => e.product.toLowerCase() === r.name.toLowerCase())
                const recent = rows.filter((e) => e.kind === 'release')[0]
                return (
                  <div key={r.name} className="ctrl-row">
                    <Badge name={r.name} />
                    <div className="ctrl-main">
                      <b>{r.name}</b>
                      <p>{r.job}</p>
                      {recent && (
                        <p>
                          Latest change · {formatDate(recent.date)} · {recent.text}
                        </p>
                      )}
                    </div>
                    <span className="ctrl-count">
                      {rows.length} record{rows.length === 1 ? '' : 's'}
                    </span>
                    {r.url && (
                      <a
                        className="btn icon"
                        href={r.url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={'Open ' + r.name}
                      >
                        <ArrowUpRight size={16} />
                      </a>
                    )}
                  </div>
                )
              })}
              <p className="ctrl-body">
                A watchlist sets the comparison. Add authorized sources to monitor these apps or record a
                verified product change under Evidence.
              </p>
            </Panel>
          )}
        </>
      )}
      {tab === 'sources' && (
        <>
          {discovery && (
            <Panel
              title="Website monitoring"
              tools={
                <a className="btn small" href={'#brief?workspace=' + encodeURIComponent(w.id)}>
                  <Radar size={15} aria-hidden /> Manage monitoring
                </a>
              }
            >
              <div className="ctrl-monitor-summary">
                <div>
                  <span className="ctrl-kicker">Saved websites</span>
                  <strong>{discovery.monitoring ? 'Checks enabled' : 'Monitoring paused'}</strong>
                  <p>
                    {formatCount(discovery.competitors.length, 'competitor suggestion')} in your latest
                    research
                  </p>
                </div>
                <dl>
                  <div>
                    <dt>Last check</dt>
                    <dd>{formatDate(discovery.lastChecked, true, true)}</dd>
                  </div>
                  <div>
                    <dt>Next check</dt>
                    <dd>
                      {discovery.monitoring
                        ? discovery.nextCheck
                          ? formatDate(discovery.nextCheck, true, true)
                          : 'Not scheduled'
                        : 'Paused'}
                    </dd>
                  </div>
                </dl>
              </div>
              {discovery.error && <p className="ctrl-coverage-warning">{discovery.error}</p>}
              <div className="ctrl-source-grid">
                {discovery.coverage.map((source) => (
                  <details className="ctrl-coverage-card" key={source.id}>
                    <summary>
                      <span>{source.label}</span>
                      <span className="ctrl-coverage-status" data-state={source.status}>
                        {coverageNames[source.status]}
                      </span>
                    </summary>
                    <p>{source.detail}</p>
                  </details>
                ))}
              </div>
              <p className="ctrl-footnote">
                {data.user.local
                  ? 'Website checks run while this local server is running.'
                  : 'Website checks run daily when enabled; timing depends on source availability.'}{' '}
                Customer feedback feeds are managed separately below.
              </p>
            </Panel>
          )}
          <Panel
            title="Customer feedback feeds"
            tools={
              owner &&
              !w.demo && (
                <button
                  className="btn primary small"
                  onClick={() => (w.setupRequired ? importNotes() : show({ type: 'feed' }))}
                >
                  <Plus size={16} />
                  {w.setupRequired ? 'Set up customer research' : 'Add source'}
                </button>
              )
            }
          >
            {w.demo && (
              <p className="ctrl-hint">
                This example uses fictional records. Switch to a private workspace to connect an authorized
                feed.
              </p>
            )}
            {!w.demo && (
              <div className="ctrl-hint">
                <p>
                  {activeFeedbackFeeds.length
                    ? formatCount(activeFeedbackFeeds.length, 'feedback feed') +
                      ' enabled for the products listed below.'
                    : 'No customer feedback feeds are active. Connect an authorized feed or add your own research notes.'}
                </p>
                {w.setupRequired && (
                  <p>
                    Complete customer research details in Watchlist before importing feedback or connecting a
                    feed.
                  </p>
                )}
                {data.user.role !== 'reviewer' &&
                  w.sources.some((s) => s.enabled && s.provider === 'manual') && (
                    <button className="text-action" type="button" onClick={importNotes}>
                      Add notes or CSV <ArrowUpRight size={14} />
                    </button>
                  )}
              </div>
            )}
            {w.sources.map((s) => (
              <div className="ctrl-row" key={s.id}>
                {s.provider === 'manual' ? <FileText size={19} /> : <Database size={19} />}
                <div className="ctrl-main">
                  <b>{s.name}</b>
                  <span className="ctrl-status">{access(s, w.configStatus[s.id])}</span>
                  <p>
                    {providers[s.provider]} {s.product && '· ' + s.product} ·{' '}
                    {formatCount(w.evidence.filter((e) => e.sourceId === s.id).length, 'record')}
                  </p>
                  {s.lastSuccess && <p>Last import {formatDate(s.lastSuccess, true, true)}</p>}
                  {s.lastError && <ErrorText message={s.lastError} />}
                  <details className="ctrl-inline-details">
                    <summary>Permissions and connection details</summary>
                    <p>
                      {formatCount(s.retentionDays, 'day')} ·{' '}
                      {s.exportAllowed ? 'Export allowed' : 'In-app only'}
                    </p>
                    <p>
                      {s.policy} · Through {formatDate(s.expires)}
                    </p>
                    {s.configKey && s.provider !== 'gnome' && (
                      <code>
                        {s.configKey} · {s.provider} · {w.id}
                      </code>
                    )}
                  </details>
                </div>
                {owner && (
                  <div className="ctrl-actions">
                    {s.provider !== 'manual' && (
                      <button
                        className="btn small"
                        disabled={busy || !s.enabled || !w.configStatus[s.id]}
                        onClick={() => perform('sync', { id: s.id })}
                      >
                        <RefreshCw size={14} />
                        Sync
                      </button>
                    )}
                    <button
                      className="btn small"
                      disabled={busy}
                      onClick={() => perform('toggle', { id: s.id })}
                    >
                      {s.enabled ? <Pause size={14} /> : <Play size={14} />}
                      {s.enabled ? 'Pause' : 'Enable'}
                    </button>
                    <button
                      className="btn small"
                      disabled={busy}
                      onClick={() => show({ type: 'policy', source: s })}
                    >
                      <FileCheck size={14} />
                      Policy
                    </button>
                    <button
                      className="btn icon"
                      aria-label={'Remove ' + s.name}
                      disabled={busy}
                      onClick={() => show({ type: 'disconnect', source: s })}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </Panel>
          <details className="ctrl-disclosure ctrl-section-disclosure">
            <summary>
              <span>Collection and coverage</span>
              <small>Feed scheduling, supported providers and permissions</small>
            </summary>
            <div className="ctrl-disclosure-content">
              <div className="ctrl-body">
                <p>
                  Eligible feeds refresh daily while scheduling is active. Expiration is checked on access and
                  during maintenance. Monday drafts start at 06:00 UTC. Reports stay private until reviewed.
                </p>
                <p>
                  {w.lastScheduled
                    ? 'Last scheduled change ' + formatDate(w.lastScheduled, true, true)
                    : 'No scheduled feedback imports recorded.'}
                </p>
              </div>
              <div className="ctrl-row">
                <Rss size={18} />
                <div className="ctrl-main">
                  <b>GIMP and Shotwell</b>
                  <GnomeNotice />
                </div>
              </div>
              <div className="ctrl-row">
                <ShieldCheck size={19} />
                <div className="ctrl-main">
                  <b>Reddit and app stores</b>
                  <p>
                    Reddit needs a commercial agreement. Publisher APIs cover your own apps. A contracted feed
                    can cover competitor reviews.
                  </p>
                </div>
              </div>
              <div className="ctrl-row">
                <LockKeyhole size={18} />
                <div className="ctrl-main">
                  <b>Google Maps</b>
                  <p>
                    Collection disabled. Standard terms restrict storage and extraction of reviews. Use
                    consented first-party research.
                  </p>
                </div>
              </div>
            </div>
          </details>
          <Panel title="Import history">
            {!w.runs.length && (
              <p className="ctrl-body">Imports will appear here after a note, file or feed is processed.</p>
            )}
            {w.runs.map((r) => (
              <div key={r.id} className="ctrl-row">
                <ClipboardCheck size={17} />
                <div className="ctrl-main">
                  <b>
                    {w.sources.find((s) => s.id === r.sourceId)?.name || 'Removed source'} · {r.status}
                  </b>
                  <p>
                    {r.accepted} added · {r.updated} updated · {r.duplicates} duplicates · {r.deleted} deleted
                  </p>
                  {r.errors.length > 0 && (
                    <details>
                      <summary>View issues</summary>
                      {r.errors.map((x, i) => (
                        <p key={i}>{x}</p>
                      ))}
                    </details>
                  )}
                </div>
                <span className="ctrl-count">{formatDate(r.at, true, true)}</span>
              </div>
            ))}
          </Panel>
        </>
      )}
      {tab === 'settings' && (
        <>
          <Panel title="Workspace details">
            <div className="ctrl-row">
              <Badge name={p.name} company />
              <div className="ctrl-main">
                <b>
                  {p.name} · {w.demo ? 'Example' : 'Private'}
                </b>
                <p>
                  {data.user.name} · {data.user.role}
                </p>
                <p>
                  {p.country ? 'Customer research market · ' + p.country : 'Customer research market not set'}
                </p>
              </div>
            </div>
            <div className="ctrl-row">
              <LockKeyhole size={18} />
              <div className="ctrl-main">
                <b>Data handling</b>
                <p>
                  Records expire by source policy. Removing data invalidates dependent decisions. Downloaded
                  reports must be managed separately.
                </p>
              </div>
            </div>
          </Panel>
          {owner && (
            <Panel
              title="Workspace access"
              tools={
                !data.user.local && (
                  <button className="btn small" onClick={() => show({ type: 'invite' })}>
                    <UserPlus size={15} /> Issue key
                  </button>
                )
              }
            >
              <p className="ctrl-body">
                {data.user.local
                  ? 'Single-user mode on this Mac. Team access is not enabled for this local workspace.'
                  : 'Analysts manage the watchlist and evidence. Reviewers approve briefs and record decisions. Keys grant access only to this workspace for 30 days.'}
              </p>
              {data.user.local && (
                <details className="ctrl-disclosure ctrl-inset-disclosure">
                  <summary>Local access configuration</summary>
                  <p className="ctrl-disclosure-content">
                    Set HELION_OWNER_KEY and restart to require sign-in before issuing scoped team keys.
                  </p>
                </details>
              )}
              {data.members?.map((m) => (
                <div key={m.id} className="ctrl-row">
                  <KeyRound size={17} />
                  <div className="ctrl-main">
                    <b>{m.name}</b>
                    <p>
                      {m.role} · Expires {formatDate(m.expires)}
                    </p>
                  </div>
                  <button
                    className="btn small"
                    onClick={() => show({ type: 'revoke', id: m.id, name: m.name })}
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </Panel>
          )}
          <details className="ctrl-disclosure ctrl-section-disclosure">
            <summary>
              <span>Advanced workspace tools</span>
              <small>
                Analysis details{owner && data.diagnostics ? ', evaluations and diagnostics' : ''}
              </small>
            </summary>
            <div className="ctrl-advanced-content">
              <Panel title="Analysis and workspace details">
                <div className="ctrl-row">
                  <ShieldCheck size={19} aria-hidden />
                  <div className="ctrl-main">
                    <b>Local analysis</b>
                    <p>
                      {w.analysis?.model || 'MiniLM-L6-v2'} · English feedback. Unsupported languages require
                      manual review. No external AI service receives your feedback.
                    </p>
                  </div>
                </div>
                <div className="ctrl-row">
                  <div className="ctrl-main">
                    <b>Workspace ID</b>
                    <code>{w.id}</code>
                  </div>
                </div>
              </Panel>
              {owner && data.diagnostics && (
                <Evaluations key={w.id} diagnostics={data.diagnostics} sample={w.demo} />
              )}
              {!w.demo &&
                data.user.role !== 'reviewer' &&
                ['vidlash', 'gateleaf'].includes(p.name.toLowerCase()) && (
                  <Rehearsal data={data} act={act} busy={busy} />
                )}
            </div>
          </details>
        </>
      )}
      {view && (
        <Modal title={labels[view.type]} overline={p.name} busy={busy} close={() => show(null)}>
          {view.type === 'project' && (
            <ProjectForm
              product={p}
              busy={busy}
              locked={w.evidence.length > 0}
              save={(product) => perform('product', { product })}
            />
          )}
          {(view.type === 'policy' || view.type === 'feed') && (
            <FeedForm
              w={w}
              busy={busy}
              source={view.type === 'policy' ? view.source : undefined}
              editWatchlist={() => show({ type: 'project' })}
              save={(v) => perform(view.type === 'policy' ? 'policy' : 'source', v)}
            />
          )}
          {view.type === 'disconnect' && (
            <div className="stack">
              <p>
                Remove all evidence from {view.source.name}, its import history and dependent analysis?
                Related decisions will be invalidated. This cannot be undone.
              </p>
              <button
                disabled={busy}
                className="btn danger"
                onClick={() => perform('disconnect', { id: view.source.id })}
              >
                Remove source data
              </button>
            </div>
          )}
          {view.type === 'revoke' && (
            <div className="stack">
              <p>Revoke the key for {view.name}? Active sessions will lose access on the next request.</p>
              <button
                className="btn danger"
                disabled={busy}
                onClick={() => perform('revoke', { id: view.id })}
              >
                Revoke access
              </button>
            </div>
          )}
          {view.type === 'invite' &&
            (secret ? (
              <div className="stack">
                <p>This key is shown once. Store it securely.</p>
                <code className="ctrl-hint">{secret}</code>
                <button
                  className="btn"
                  onClick={async () => {
                    setError('')
                    try {
                      await navigator.clipboard.writeText(secret)
                      copy(true)
                    } catch {
                      copy(false)
                      setError('Select and copy the key manually.')
                    }
                  }}
                >
                  <Copy size={15} />
                  {copied ? 'Copied' : 'Copy key'}
                </button>
              </div>
            ) : (
              <form className="stack" onSubmit={(e) => perform('invite', form(e))}>
                <label className="field">
                  Name
                  <input name="name" maxLength={70} required />
                </label>
                <label className="field">
                  Role
                  <select name="role">
                    <option value="reviewer">Reviewer</option>
                    <option value="analyst">Analyst</option>
                  </select>
                </label>
                <button className="btn primary" disabled={busy}>
                  Create 30-day key
                </button>
              </form>
            ))}
          <ErrorText message={error} />
        </Modal>
      )}
    </div>
  )
}
