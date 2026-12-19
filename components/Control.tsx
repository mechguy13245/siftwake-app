'use client'
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  BookOpenCheck,
  CalendarClock,
  ChevronDown,
  ClipboardCheck,
  Clock3,
  Copy,
  Cpu,
  Database,
  Download,
  FileCheck,
  FilePlus2,
  FileText,
  Files,
  KeyRound,
  Layers,
  LockKeyhole,
  Pause,
  Pencil,
  Play,
  Plus,
  Radar,
  RefreshCw,
  Rss,
  ShieldCheck,
  Timer,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react'
import { gnomePolicy, gnomeProduct } from '@/lib/gnome'
import { countryName } from '@/lib/countries'
import type { Discovery, DiscoveryCoverage } from '@/lib/discovery/types'
import type { Act, Competitor, ControlProps, Product, Provider, Run, Snapshot, Source } from '@/lib/types'
import { Badge, ErrorText, formatCount, formatDate, iso, Modal, WebLink } from './ui'
import { checked, coverageLabels, excerpt, humanDates, nextCheckLabel, SourceLink } from './research'
import { CountryField } from './CountryField'
import { Comparison } from './Comparison'
import { Evaluations } from './Evaluations'
import { Rehearsal, rehearsalStudy } from './Rehearsal'
import './control.css'

type Workspace = Snapshot['workspace']
type View =
  | { type: 'feed' | 'invite' | 'project' }
  | { type: 'policy' | 'disconnect'; source: Source }
  | { type: 'revoke'; id: string; name: string }
type Tone = 'positive' | 'caution' | 'negative' | 'neutral' | 'info'
type Perform = (action: string, params: Parameters<Act>[1]) => Promise<void>

const providers: Record<Provider, string> = {
  manual: 'Notes & CSV',
  apple: 'App Store Connect',
  play: 'Google Play',
  reddit: 'Reddit',
  licensed: 'Licensed feed',
  gnome: 'GNOME Discourse (RSS)',
}
const coverageTones: Record<DiscoveryCoverage['status'], Tone> = {
  active: 'positive',
  partial: 'caution',
  'not-connected': 'neutral',
  blocked: 'caution',
}
const runStates: Record<Run['status'], { label: string; tone: Tone }> = {
  success: { label: 'Complete', tone: 'positive' },
  partial: { label: 'Partial', tone: 'caution' },
  failed: { label: 'Failed', tone: 'negative' },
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
function shortDate(value: string) {
  return formatDate(value, new Date(value).getUTCFullYear() !== new Date().getUTCFullYear())
}
/** One line per coverage source. The full server explanation stays behind Details. */
function coverageSummary(c: DiscoveryCoverage, d: Discovery) {
  if (c.status === 'not-connected') return 'Nothing collected'
  if (c.id === 'search')
    return d.lastDiscovered ? 'Last search ' + shortDate(d.lastDiscovered) : 'No search completed yet'
  const pages = c.id === 'websites' ? /(\d+) of (\d+) monitored pages? read/i.exec(c.detail) : null
  if (pages) return pages[2] === '0' ? 'No pages checked yet' : pages[1] + ' of ' + pages[2] + ' pages read'
  return excerpt(humanDates(c.detail), 60)
}
function marketName(code: string) {
  const name = countryName(code)
  return name ? name + ' · ' + code : code
}
function access(s: Source, ready: boolean): { label: string; tone: Tone } {
  if (s.expires < iso()) return { label: 'Expired', tone: 'negative' }
  if (!ready) return { label: 'Setup required', tone: 'caution' }
  if (!s.enabled) return { label: 'Paused', tone: 'neutral' }
  if (s.lastError) return { label: 'Check feed', tone: 'negative' }
  if (s.provider === 'manual') return { label: 'Available', tone: 'positive' }
  if (!s.lastSuccess) return { label: 'Awaiting sync', tone: 'info' }
  return Date.now() - Date.parse(s.lastSuccess) > 172800000
    ? { label: 'Stale', tone: 'caution' }
    : { label: 'Current', tone: 'positive' }
}

function Status({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className="ctrl-status" data-tone={tone}>
      {children}
    </span>
  )
}
function Section({
  title,
  description,
  actions,
  children,
}: {
  title: string
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  const id = useId()
  return (
    <section className="ctrl-section" aria-labelledby={id}>
      <div className="ctrl-section-head">
        <div>
          <h2 id={id}>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className="ctrl-section-actions">{actions}</div>}
      </div>
      {children}
    </section>
  )
}
function Disclosure({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <details className="ctrl-disclosure">
      <summary>
        <span className="ctrl-disclosure-label">
          <b>{title}</b>
          {hint && <small>{hint}</small>}
        </span>
        <ChevronDown className="ctrl-chevron" size={16} aria-hidden />
      </summary>
      <div className="ctrl-disclosure-body">{children}</div>
    </details>
  )
}
function FormGroup({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <div className="ctrl-form-group" role="group" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {children}
    </div>
  )
}
/** Dialog footer. Errors sit next to the action that caused them. */
function Actions({ error, children }: { error?: string; children: ReactNode }) {
  return (
    <>
      <ErrorText message={error} />
      <div className="form-actions">{children}</div>
    </>
  )
}

function ProjectForm({
  product,
  locked,
  busy,
  error,
  save,
  submitLabel,
  compact = false,
  cancel,
}: {
  product: Product
  locked: boolean
  busy: boolean
  error?: string
  save: (product: Product) => void
  submitLabel: string
  /** First-time setup: options, due date and competitors collapse under "More options". */
  compact?: boolean
  cancel?: () => void
}) {
  const [rivals, setRivals] = useState(product.competitors)
  const [due, setDue] = useState(product.due)
  const id = useId()
  const edit = (index: number, change: Partial<Competitor>) =>
    setRivals(rivals.map((rival, i) => (i === index ? { ...rival, ...change } : rival)))
  const details = (
    <>
      <label className="field">
        Options to compare
        <textarea
          name="options"
          rows={2}
          defaultValue={product.options}
          maxLength={1200}
          placeholder="The approaches you are choosing between"
        />
      </label>
      <label className="field ctrl-due">
        Decision due
        <input type="date" name="due" required value={due} onChange={(e) => setDue(e.target.value)} />
      </label>
      <div className="ctrl-rivals" role="group" aria-labelledby={id + '-rivals'}>
        <div className="ctrl-rivals-head">
          <span id={id + '-rivals'}>Competitors</span>
          <button
            type="button"
            className="btn small"
            onClick={() => setRivals([...rivals, { name: '', job: '' }])}
          >
            <Plus size={15} aria-hidden /> Add competitor
          </button>
        </div>
        {rivals.length ? (
          <ol className="ctrl-rival-list">
            {rivals.map((r, i) => (
              <li key={i} className="ctrl-rival">
                <div className="ctrl-rival-fields">
                  <input
                    aria-label={'Competitor ' + (i + 1)}
                    maxLength={70}
                    required
                    placeholder="Product name"
                    value={r.name}
                    onChange={(e) => edit(i, { name: e.target.value })}
                  />
                  <input
                    aria-label={'Website ' + (i + 1)}
                    type="url"
                    pattern="https://.*"
                    maxLength={500}
                    placeholder="Website (https://…)"
                    value={r.url || ''}
                    onChange={(e) => edit(i, { url: e.target.value })}
                  />
                  <input
                    aria-label={'Task ' + (i + 1)}
                    maxLength={240}
                    placeholder="Task to compare"
                    value={r.job}
                    onChange={(e) => edit(i, { job: e.target.value })}
                  />
                </div>
                <button
                  className="btn icon quiet"
                  type="button"
                  aria-label={'Remove competitor ' + (i + 1)}
                  onClick={() => setRivals(rivals.filter((_, j) => i !== j))}
                >
                  <X size={15} aria-hidden />
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="ctrl-rivals-empty">No competitors yet.</p>
        )}
      </div>
    </>
  )
  return (
    <form
      className={'ctrl-project' + (compact ? ' ctrl-project-compact' : '')}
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
          <div className="field">
            <label htmlFor={id + '-name'}>Product name</label>
            <input
              id={id + '-name'}
              required
              name="name"
              readOnly={locked}
              defaultValue={product.name}
              maxLength={70}
              aria-describedby={locked ? id + '-locked' : undefined}
            />
            {locked && (
              <small id={id + '-locked'} className="muted">
                Fixed once evidence is imported
              </small>
            )}
          </div>
          <CountryField label="Market code" defaultValue={product.country} />
        </div>
        <label className="field">
          Research question
          <textarea required rows={2} name="question" defaultValue={product.question} maxLength={300} />
        </label>
        {compact ? (
          <details
            className="ctrl-more"
            // Hidden required fields must never block submission silently.
            onInvalid={(e) => {
              e.currentTarget.open = true
            }}
          >
            <summary>
              <span className="ctrl-disclosure-label">
                <b>More options</b>
                <small>
                  {(due ? 'Decision due ' + formatDate(due) : 'No decision date') +
                    ' · ' +
                    formatCount(rivals.length, 'competitor')}
                </small>
              </span>
              <ChevronDown className="ctrl-chevron" size={16} aria-hidden />
            </summary>
            <div className="ctrl-more-body">{details}</div>
          </details>
        ) : (
          details
        )}
        {compact ? (
          <>
            <ErrorText message={error} />
            <div className="ctrl-setup-submit">
              <button className="btn primary">
                {submitLabel} <ArrowRight size={15} aria-hidden />
              </button>
            </div>
          </>
        ) : (
          <Actions error={error}>
            {cancel && (
              <button type="button" className="btn" onClick={cancel}>
                Cancel
              </button>
            )}
            <button className="btn primary">{submitLabel}</button>
          </Actions>
        )}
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
    <FormGroup title="Permissions">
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
        <p className="ctrl-hint" data-tone="caution">
          Saving returns the brief to draft for review. Shorter retention can permanently remove records and
          invalidate decisions. Extending a policy only affects new imports.
        </p>
      )}
    </FormGroup>
  )
}
function FeedForm({
  w,
  source: s,
  busy,
  error,
  save,
  editFocus,
  cancel,
}: {
  w: Workspace
  source?: Source
  busy: boolean
  error: string
  save: (p: Record<string, unknown>) => void
  editFocus: () => void
  cancel: () => void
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
  const ready = provider !== 'gnome' || !!gnome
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
      <fieldset disabled={busy} className="stack ctrl-feed-form">
        <FormGroup title="Source">
          {s ? (
            <p className="ctrl-source-line">
              {providers[s.provider]}
              {s.product && ' · ' + s.product}
            </p>
          ) : (
            <div className="form-grid">
              <label className="field">
                Provider
                <select
                  data-first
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
                  {!choices.length && <option value="">No supported product</option>}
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
                  <p>
                    Add GIMP or Shotwell as a competitor in your research focus, then return to Add source.
                  </p>
                  <button className="text-action" type="button" onClick={editFocus}>
                    <Pencil size={14} aria-hidden /> Edit research focus
                  </button>
                </>
              )}
            </div>
          )}
          {ready && (
            <label className="field" key={gnome?.key}>
              Source name
              <input
                name="name"
                defaultValue={s?.name || (gnome ? selected + ' support topics' : '')}
                maxLength={70}
                required
                placeholder="Studio reviews"
              />
            </label>
          )}
        </FormGroup>
        {!s && provider !== 'gnome' && (
          <FormGroup title="Connection">
            <p className="ctrl-hint">
              {['apple', 'play'].includes(provider)
                ? 'Publisher access covers only your own app.'
                : provider === 'reddit'
                  ? 'Reddit monitoring needs written commercial approval.'
                  : 'This feed covers only products in your agreement.'}{' '}
              Ask an administrator to configure {selected} before collection can start. Agree on the same
              prefix below.
            </p>
            <label className="field">
              Server environment prefix
              <input
                required
                name="configKey"
                pattern="[A-Z][A-Z0-9_]{0,63}"
                maxLength={64}
                placeholder={examplePrefix}
                value={prefix}
                onChange={(e) => {
                  setPrefix(e.target.value.toUpperCase())
                  setCopied(false)
                }}
              />
            </label>
            <details className="ctrl-inline-details">
              <summary>
                Connection instructions and setup note
                <ChevronDown className="ctrl-chevron" size={14} aria-hidden />
              </summary>
              <div className="ctrl-hint">
                <p>
                  Keep credentials on the server. Prefix each variable with {prefix || examplePrefix}_. Set{' '}
                  {instructions[provider]}
                </p>
                <code>
                  {prefix || examplePrefix}_WORKSPACE={w.id}
                  <br />
                  {prefix || examplePrefix}_PROVIDER={provider}
                </code>
                <button className="text-action" type="button" onClick={copySetup}>
                  <Copy size={14} aria-hidden />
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
            {provider !== 'reddit' && (
              <label className="ctrl-check">
                <input type="checkbox" name="complete" />
                This source includes all written reviews in its coverage window.
              </label>
            )}
          </FormGroup>
        )}
        {ready && <FeedPolicy key={gnome?.key} source={s} gnomeName={gnome && selected} />}
        <Actions error={error}>
          <button type="button" className="btn" onClick={cancel}>
            Cancel
          </button>
          {ready && <button className="btn primary">{s ? 'Save policy' : 'Add source'}</button>}
        </Actions>
      </fieldset>
    </form>
  )
}

function CoverageCard({ coverage: c, summary }: { coverage: DiscoveryCoverage; summary: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <li className="ctrl-coverage-card" data-state={c.status}>
      <div className="ctrl-coverage-head">
        <h4>{c.label}</h4>
        <Status tone={coverageTones[c.status]}>{coverageLabels[c.status]}</Status>
      </div>
      <div className="ctrl-coverage-foot">
        <p>{summary}</p>
        <button
          type="button"
          className="ctrl-toggle"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          Details<span className="sr-only"> for {c.label}</span>
          <ChevronDown className="ctrl-chevron" size={14} aria-hidden />
        </button>
      </div>
      <div id={id} className="ctrl-coverage-details" hidden={!open}>
        <p>{humanDates(c.detail)}</p>
        {!!c.links?.length && (
          <>
            <p className="ctrl-links-note">
              {formatCount(c.links.length, 'public search')} · results are not imported
            </p>
            <ul className="ctrl-links">
              {c.links.map((link) => (
                <li key={link.url}>
                  <SourceLink url={link.url}>{link.label}</SourceLink>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </li>
  )
}
function WebsiteMonitoring({
  discovery: d,
  workspaceId,
  local,
}: {
  discovery: Discovery
  workspaceId: string
  local: boolean
}) {
  const id = useId()
  return (
    <Section
      title="Website monitoring"
      description="Competitor websites saved in your research, checked for changes."
      actions={
        <a className="btn small" href={'#brief?workspace=' + encodeURIComponent(workspaceId)}>
          <Radar size={15} aria-hidden /> Manage monitoring
        </a>
      }
    >
      <div className="panel ctrl-card">
        <dl className="ctrl-stats">
          <div>
            <dt>Monitoring</dt>
            <dd>
              <Status tone={d.monitoring ? 'positive' : 'neutral'}>
                {d.monitoring ? 'Enabled' : 'Paused'}
              </Status>
            </dd>
          </div>
          <div>
            <dt>Last check</dt>
            <dd>{checked(d.lastChecked)}</dd>
          </div>
          <div>
            <dt>Next check</dt>
            <dd>{d.monitoring ? (d.nextCheck ? nextCheckLabel(d.nextCheck) : 'Not scheduled') : 'Paused'}</dd>
          </div>
          <div>
            <dt>Competitors</dt>
            <dd>{formatCount(d.competitors.length, 'suggestion')}</dd>
          </div>
        </dl>
        {d.error && (
          <p className="ctrl-notice" data-tone="caution">
            <AlertTriangle size={15} aria-hidden />
            {d.error}
          </p>
        )}
        <div className="ctrl-coverage">
          <h3 id={id}>Coverage by source</h3>
          <ul className="ctrl-coverage-grid" aria-labelledby={id}>
            {d.coverage.map((c) => (
              <CoverageCard key={c.id} coverage={c} summary={coverageSummary(c, d)} />
            ))}
          </ul>
        </div>
        <p className="ctrl-footnote">
          <Clock3 size={14} aria-hidden />
          {local
            ? 'Website checks run while this local server is running.'
            : 'Website checks run daily when enabled; timing depends on source availability.'}
        </p>
      </div>
    </Section>
  )
}
function SourceRow({
  source: s,
  w,
  owner,
  busy,
  perform,
  show,
}: {
  source: Source
  w: Workspace
  owner: boolean
  busy: boolean
  perform: Perform
  show: (view: View) => void
}) {
  const status = access(s, w.configStatus[s.id])
  const Icon = s.provider === 'manual' ? FileText : s.provider === 'gnome' ? Rss : Database
  const records = w.evidence.filter((e) => e.sourceId === s.id).length
  return (
    <div className="ctrl-row">
      <span className="ctrl-row-icon">
        <Icon size={17} aria-hidden />
      </span>
      <div className="ctrl-main">
        <div className="ctrl-row-title">
          <b>{s.name}</b>
          <Status tone={status.tone}>{status.label}</Status>
        </div>
        <p>
          {[
            providers[s.provider],
            s.product,
            formatCount(records, 'record'),
            s.lastSuccess && 'Last import ' + formatDate(s.lastSuccess, true, true),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {s.lastError && <ErrorText message={s.lastError} />}
        <details className="ctrl-inline-details">
          <summary>
            Permissions and connection details
            <ChevronDown className="ctrl-chevron" size={14} aria-hidden />
          </summary>
          <dl className="ctrl-pairs">
            <div>
              <dt>Agreement</dt>
              <dd>{s.policy}</dd>
            </div>
            <div>
              <dt>Authorized through</dt>
              <dd>{formatDate(s.expires)}</dd>
            </div>
            <div>
              <dt>Storage</dt>
              <dd>
                {formatCount(s.retentionDays, 'day')} · {s.exportAllowed ? 'Export allowed' : 'In-app only'}
              </dd>
            </div>
            {s.configKey && s.provider !== 'gnome' && (
              <div>
                <dt>Connection</dt>
                <dd>
                  <code>
                    {s.configKey} · {s.provider} · {w.id}
                  </code>
                </dd>
              </div>
            )}
          </dl>
        </details>
      </div>
      {owner && (
        <div className="ctrl-actions">
          {s.provider !== 'manual' && (
            <button
              className="btn small"
              disabled={busy || !s.enabled || !w.configStatus[s.id]}
              onClick={() => void perform('sync', { id: s.id })}
            >
              <RefreshCw size={14} aria-hidden />
              Sync
            </button>
          )}
          <button className="btn small" disabled={busy} onClick={() => void perform('toggle', { id: s.id })}>
            {s.enabled ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden />}
            {s.enabled ? 'Pause' : 'Enable'}
          </button>
          <button className="btn small" disabled={busy} onClick={() => show({ type: 'policy', source: s })}>
            <FileCheck size={14} aria-hidden />
            Policy
          </button>
          <button
            className="btn icon danger"
            aria-label={'Remove ' + s.name}
            disabled={busy}
            onClick={() => show({ type: 'disconnect', source: s })}
          >
            <Trash2 size={15} aria-hidden />
          </button>
        </div>
      )}
    </div>
  )
}
function ImportHistory({ runs, sources }: { runs: Run[]; sources: Source[] }) {
  const id = useId()
  return (
    <section className="panel ctrl-card ctrl-list" aria-labelledby={id}>
      <div className="ctrl-list-head">
        <h3 id={id}>Import history</h3>
      </div>
      {runs.length ? (
        runs.map((r) => {
          const state = runStates[r.status]
          return (
            <div key={r.id} className="ctrl-run">
              <span className="ctrl-row-icon">
                <ClipboardCheck size={16} aria-hidden />
              </span>
              <div className="ctrl-main">
                <div className="ctrl-row-title">
                  <b>{sources.find((s) => s.id === r.sourceId)?.name || 'Removed source'}</b>
                  <Status tone={state.tone}>{state.label}</Status>
                </div>
                <p>
                  {r.accepted} added · {r.updated} updated · {r.duplicates} duplicates · {r.deleted} deleted
                </p>
                {r.errors.length > 0 && (
                  <details className="ctrl-inline-details">
                    <summary>
                      View issues ({r.errors.length})
                      <ChevronDown className="ctrl-chevron" size={14} aria-hidden />
                    </summary>
                    <ul className="ctrl-issues">
                      {r.errors.map((x, i) => (
                        <li key={i}>{x}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
              <time className="ctrl-run-date" dateTime={r.at}>
                {formatDate(r.at, true, true)}
              </time>
            </div>
          )
        })
      ) : (
        <p className="ctrl-list-empty">Imports will appear here after a note, file or feed is processed.</p>
      )}
    </section>
  )
}
function CollectionNotes({ lastScheduled }: { lastScheduled?: string }) {
  return (
    <Disclosure title="Collection and coverage" hint="Feed scheduling, supported providers and permissions">
      <ul className="ctrl-notes">
        <li>
          <CalendarClock size={17} aria-hidden />
          <div>
            <b>Scheduling</b>
            <p>
              Eligible feeds refresh daily while scheduling is active. Expiration is checked on access and
              during maintenance. Monday drafts start at 06:00 UTC. Reports stay private until reviewed.
            </p>
            <p>
              {lastScheduled
                ? 'Last scheduled change ' + formatDate(lastScheduled, true, true)
                : 'No scheduled feedback imports recorded.'}
            </p>
          </div>
        </li>
        <li>
          <Rss size={17} aria-hidden />
          <div>
            <b>GIMP and Shotwell</b>
            <GnomeNotice />
          </div>
        </li>
        <li>
          <ShieldCheck size={17} aria-hidden />
          <div>
            <b>Reddit and app stores</b>
            <p>
              Reddit needs a commercial agreement. Publisher APIs cover your own apps. A contracted feed can
              cover competitor reviews.
            </p>
          </div>
        </li>
        <li>
          <LockKeyhole size={17} aria-hidden />
          <div>
            <b>Google Maps</b>
            <p>
              Collection disabled. Standard terms restrict storage and extraction of reviews. Use consented
              first-party research.
            </p>
          </div>
        </li>
      </ul>
    </Disclosure>
  )
}

/**
 * Customer research setup for workspaces created from a website. Website
 * monitoring works without it; customer evidence, findings and decisions need a
 * market and research question first.
 */
export function ResearchSetup({
  data,
  act,
  busy,
  focus = false,
}: {
  data: Snapshot
  act: Act
  busy: boolean
  /** Scroll to the form and focus the market field, e.g. after "Set up customer research". */
  focus?: boolean
}) {
  const w = data.workspace
  const canEdit = data.user.role !== 'reviewer'
  const box = useRef<HTMLElement>(null)
  const id = useId()
  const [error, setError] = useState('')
  useEffect(() => {
    if (!focus || !box.current) return
    const market = box.current.querySelector<HTMLInputElement>('input[name="country"]')
    if (!market) {
      box.current.scrollIntoView({ block: 'start', behavior: 'instant' })
      return
    }
    market.focus({ preventScroll: true })
    // On small screens the introduction fills the first view; centre the field below the sticky header.
    market.scrollIntoView({ block: 'center', behavior: 'instant' })
  }, [focus, w.id])
  async function save(product: Product) {
    setError('')
    try {
      await act('product', { product })
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const steps = [
    { icon: Files, title: 'Import feedback', detail: 'Notes, CSV files or feeds you connect' },
    { icon: Layers, title: 'Review findings', detail: 'Each theme links to its original records' },
    { icon: BookOpenCheck, title: 'Decide', detail: 'Log decisions, then approve and export' },
  ]
  return (
    <section ref={box} className="panel ctrl-setup" aria-labelledby={id}>
      <div className={'ctrl-setup-grid' + (canEdit ? '' : ' ctrl-setup-readonly')}>
        <div className="ctrl-setup-intro">
          <h2 id={id}>Set up customer research</h2>
          <p>
            Import interviews, support conversations or reviews you’re authorized to use. Siftwake turns them
            into findings that cite every record.
          </p>
          <ol className="ctrl-steps">
            {steps.map(({ icon: Icon, title, detail }) => (
              <li key={title}>
                <span className="ctrl-step-icon">
                  <Icon size={16} aria-hidden />
                </span>
                <span>
                  <b>{title}</b>
                  <small>{detail}</small>
                </span>
              </li>
            ))}
          </ol>
          {w.discovery && (
            <p className="ctrl-setup-note">
              <Radar size={14} aria-hidden /> Website monitoring keeps running without this.
            </p>
          )}
        </div>
        {canEdit ? (
          <div className="ctrl-setup-form">
            <ProjectForm
              compact
              product={w.product}
              locked={false}
              busy={busy}
              error={error}
              submitLabel="Start customer research"
              save={(product) => void save(product)}
            />
          </div>
        ) : (
          <p className="ctrl-setup-locked">
            <LockKeyhole size={16} aria-hidden /> Ask the workspace owner to complete customer research setup.
          </p>
        )}
      </div>
    </section>
  )
}

export function Control({
  data,
  act,
  busy,
  tab,
  target,
  importNotes,
}: ControlProps & { target?: string; importNotes: () => void }) {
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
  const focusId = useId()
  const w = data.workspace,
    p = w.product,
    owner = data.user.role === 'owner',
    canEdit = data.user.role !== 'reviewer'
  const discovery = w.discovery
  const activeFeedbackFeeds = w.sources.filter(
    (source) =>
      source.provider !== 'manual' && source.enabled && w.configStatus[source.id] && source.expires >= iso(),
  )
  const collecting = !w.demo && !w.setupRequired
  const addNotes = collecting && canEdit && w.sources.some((s) => s.enabled && s.provider === 'manual')
  const addSource = collecting && owner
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
    project: 'Edit research focus',
    feed: 'Add a source',
    policy: 'Source permissions',
    disconnect: 'Remove source data?',
    invite: 'Create an access key',
    revoke: 'Revoke access?',
  }
  const pageError = !view && <ErrorText message={error} />
  const removing = view?.type === 'disconnect' ? view.source : undefined
  const removedRecords = removing ? w.evidence.filter((e) => e.sourceId === removing.id).length : 0
  return (
    <div className={'controls ctrl-' + tab}>
      {tab !== 'sources' && pageError}
      {tab === 'watchlist' && !w.setupRequired && (
        <>
          <section className="panel ctrl-focus" aria-labelledby={focusId}>
            <div className="ctrl-focus-head">
              <div>
                <h2 id={focusId}>Research focus</h2>
                <h3>{p.question}</h3>
              </div>
              {canEdit && (
                <button className="btn small" onClick={() => show({ type: 'project' })}>
                  <Pencil size={14} aria-hidden />
                  Edit research focus
                </button>
              )}
            </div>
            <dl className="ctrl-facts">
              <div>
                <dt>Market</dt>
                <dd>{p.country ? marketName(p.country) : 'Not set'}</dd>
              </div>
              <div>
                <dt>Decision due</dt>
                <dd>{formatDate(p.due)}</dd>
              </div>
              <div>
                <dt>Options to compare</dt>
                <dd className={p.options ? undefined : 'muted'}>{p.options || 'Not set'}</dd>
              </div>
            </dl>
          </section>
          <Comparison data={data} />
        </>
      )}
      {tab === 'sources' && (
        <>
          {discovery && (
            <WebsiteMonitoring discovery={discovery} workspaceId={w.id} local={data.user.local} />
          )}
          <Section
            title="Customer feedback feeds"
            description="Feedback you’re authorized to use for customer research: notes, CSV imports and connected feeds."
            actions={
              (addNotes || addSource) && (
                <>
                  {addNotes && (
                    <button className="btn small" type="button" onClick={importNotes}>
                      <FilePlus2 size={15} aria-hidden /> Add notes or CSV
                    </button>
                  )}
                  {addSource && (
                    <button
                      className="btn primary small"
                      type="button"
                      onClick={() => show({ type: 'feed' })}
                    >
                      <Plus size={15} aria-hidden /> Add source
                    </button>
                  )}
                </>
              )
            }
          >
            {w.setupRequired ? (
              <div className="panel ctrl-card ctrl-empty">
                <span className="ctrl-empty-icon">
                  <Files size={20} aria-hidden />
                </span>
                <div>
                  <h3>Customer research isn’t set up yet</h3>
                  <p>
                    {canEdit
                      ? 'Add a market and research question, then import feedback you’re authorized to use or connect a feed.'
                      : 'Ask the workspace owner to set up customer research.'}
                  </p>
                </div>
                {canEdit && (
                  <button className="btn primary" type="button" onClick={importNotes}>
                    Set up customer research <ArrowRight size={15} aria-hidden />
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="panel ctrl-card ctrl-list">
                  <p className="ctrl-list-note">
                    <Database size={15} aria-hidden />
                    {w.demo
                      ? 'This example uses fictional records. Switch to a private workspace to connect an authorized feed.'
                      : activeFeedbackFeeds.length
                        ? formatCount(activeFeedbackFeeds.length, 'connected feed') + ' enabled.'
                        : 'No customer feedback feeds are connected yet.'}
                  </p>
                  {pageError}
                  {w.sources.map((s) => (
                    <SourceRow
                      key={s.id}
                      source={s}
                      w={w}
                      owner={owner}
                      busy={busy}
                      perform={perform}
                      show={show}
                    />
                  ))}
                </div>
                <ImportHistory runs={w.runs} sources={w.sources} />
              </>
            )}
            <CollectionNotes lastScheduled={w.lastScheduled} />
          </Section>
        </>
      )}
      {tab === 'settings' && (
        <>
          <Section title="Workspace" description="What this workspace holds and how you’re signed in.">
            <div className="panel ctrl-card">
              <div className="ctrl-identity">
                <Badge name={p.name} company />
                <div>
                  <b>{p.name}</b>
                  <span>{w.demo ? 'Sample workspace · fictional data' : 'Private workspace'}</span>
                </div>
              </div>
              <dl className="ctrl-facts">
                <div>
                  <dt>Signed in as</dt>
                  <dd>
                    {data.user.name} · <span className="ctrl-role">{data.user.role}</span>
                  </dd>
                </div>
                <div>
                  <dt>Customer research market</dt>
                  <dd>
                    {!w.setupRequired && p.country ? (
                      marketName(p.country)
                    ) : (
                      <>
                        <span className="muted">Not set</span>
                        {w.setupRequired && canEdit && (
                          <button className="text-action" type="button" onClick={importNotes}>
                            Set up customer research <ArrowRight size={13} aria-hidden />
                          </button>
                        )}
                      </>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Workspace ID</dt>
                  <dd>
                    <code>{w.id}</code>
                  </dd>
                </div>
              </dl>
            </div>
          </Section>
          {owner && (
            <Section
              title="Access"
              description={
                data.user.local
                  ? 'Single-user mode on this Mac. Team access is not enabled for this local workspace.'
                  : 'Access keys open this workspace only and expire after 30 days.'
              }
              actions={
                !data.user.local && (
                  <button className="btn small" type="button" onClick={() => show({ type: 'invite' })}>
                    <UserPlus size={15} aria-hidden /> Issue key
                  </button>
                )
              }
            >
              {data.user.local ? (
                <Disclosure title="Local access configuration" hint="Enable team access on this Mac">
                  <p>
                    Set <code>HELION_OWNER_KEY</code> and restart to require sign-in before issuing scoped
                    team keys.
                  </p>
                </Disclosure>
              ) : (
                <div className="panel ctrl-card ctrl-list">
                  <dl className="ctrl-roles">
                    <div>
                      <dt>Analysts</dt>
                      <dd>Manage the research focus and evidence.</dd>
                    </div>
                    <div>
                      <dt>Reviewers</dt>
                      <dd>Approve briefs and record decisions.</dd>
                    </div>
                  </dl>
                  {data.members?.length ? (
                    data.members.map((m) => (
                      <div key={m.id} className="ctrl-row">
                        <span className="ctrl-row-icon">
                          <KeyRound size={16} aria-hidden />
                        </span>
                        <div className="ctrl-main">
                          <b>{m.name}</b>
                          <p>
                            <span className="ctrl-role">{m.role}</span> · Expires {formatDate(m.expires)}
                          </p>
                        </div>
                        <div className="ctrl-actions">
                          <button
                            className="btn small danger"
                            type="button"
                            onClick={() => show({ type: 'revoke', id: m.id, name: m.name })}
                          >
                            Revoke
                          </button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="ctrl-list-empty">No access keys issued yet.</p>
                  )}
                </div>
              )}
            </Section>
          )}
          <Section title="Workspace data" description="How customer records are kept, analyzed and removed.">
            <ul className="panel ctrl-card ctrl-policy">
              <li>
                <Timer size={17} aria-hidden />
                <div>
                  <b>Retention</b>
                  <p>Records expire by source policy.</p>
                </div>
              </li>
              <li>
                <Trash2 size={17} aria-hidden />
                <div>
                  <b>Removal</b>
                  <p>Removing data invalidates dependent decisions.</p>
                </div>
              </li>
              <li>
                <Download size={17} aria-hidden />
                <div>
                  <b>Downloads</b>
                  <p>Downloaded reports must be managed separately.</p>
                </div>
              </li>
              <li>
                <Cpu size={17} aria-hidden />
                <div>
                  <b>Local analysis</b>
                  <p>
                    {w.analysis?.model || 'MiniLM-L6-v2'} · English feedback. Unsupported languages require
                    manual review. No external AI service receives your feedback.
                  </p>
                </div>
              </li>
            </ul>
          </Section>
          {!w.demo && canEdit && rehearsalStudy(p.name) && (
            <Section title="Research rehearsal" description="Moderated usability tasks with fictional data.">
              <Rehearsal data={data} act={act} busy={busy} />
            </Section>
          )}
          {owner && data.diagnostics && (
            <Section
              title="Diagnostics & evaluations"
              description="Validation results, stage timing and service status for AI runs."
            >
              <Evaluations key={w.id} diagnostics={data.diagnostics} sample={w.demo} />
            </Section>
          )}
        </>
      )}
      {view && (
        <Modal
          title={labels[view.type]}
          overline={'source' in view ? view.source.name : p.name}
          busy={busy}
          wide={view.type === 'project'}
          close={() => show(null)}
        >
          {view.type === 'project' && (
            <ProjectForm
              product={p}
              busy={busy}
              error={error}
              locked={w.evidence.length > 0}
              submitLabel="Save research focus"
              cancel={() => show(null)}
              save={(product) => void perform('product', { product })}
            />
          )}
          {(view.type === 'policy' || view.type === 'feed') && (
            <FeedForm
              w={w}
              busy={busy}
              error={error}
              source={view.type === 'policy' ? view.source : undefined}
              editFocus={() => show({ type: 'project' })}
              cancel={() => show(null)}
              save={(v) => void perform(view.type === 'policy' ? 'policy' : 'source', v)}
            />
          )}
          {removing && (
            <div className="stack">
              <p>
                Remove all evidence from <b>{removing.name}</b>, its import history and dependent analysis?
              </p>
              <ul className="ctrl-consequences">
                <li>
                  {removedRecords
                    ? formatCount(removedRecords, 'record') + ' deleted'
                    : 'No records to delete'}
                </li>
                <li>Related decisions are invalidated</li>
                <li>
                  {removing.provider === 'manual'
                    ? 'The source is paused and can be enabled again'
                    : 'The feed is disconnected'}
                </li>
              </ul>
              <p className="ctrl-irreversible">This cannot be undone.</p>
              <Actions error={error}>
                <button data-first type="button" className="btn" disabled={busy} onClick={() => show(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="btn destructive"
                  onClick={() => void perform('disconnect', { id: removing.id })}
                >
                  <Trash2 size={15} aria-hidden /> Remove source data
                </button>
              </Actions>
            </div>
          )}
          {view.type === 'revoke' && (
            <div className="stack">
              <p>
                Revoke the key for <b>{view.name}</b>? Active sessions lose access on their next request.
              </p>
              <Actions error={error}>
                <button data-first type="button" className="btn" disabled={busy} onClick={() => show(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn destructive"
                  disabled={busy}
                  onClick={() => void perform('revoke', { id: view.id })}
                >
                  Revoke access
                </button>
              </Actions>
            </div>
          )}
          {view.type === 'invite' &&
            (secret ? (
              <div className="stack">
                <p className="ctrl-hint" data-tone="caution">
                  This key is shown once. Store it securely.
                </p>
                <code className="ctrl-secret">{secret}</code>
                <Actions error={error}>
                  <button
                    type="button"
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
                    <Copy size={15} aria-hidden />
                    {copied ? 'Copied' : 'Copy key'}
                  </button>
                  <button type="button" className="btn primary" onClick={() => show(null)}>
                    Done
                  </button>
                </Actions>
              </div>
            ) : (
              <form className="stack" onSubmit={(e) => void perform('invite', form(e))}>
                <fieldset className="stack" disabled={busy}>
                  <label className="field">
                    Name
                    <input
                      data-first
                      name="name"
                      maxLength={70}
                      required
                      placeholder="Who will use this key"
                    />
                  </label>
                  <label className="field">
                    Role
                    <select name="role">
                      <option value="reviewer">Reviewer</option>
                      <option value="analyst">Analyst</option>
                    </select>
                  </label>
                  <dl className="ctrl-roles ctrl-hint">
                    <div>
                      <dt>Reviewer</dt>
                      <dd>Approves briefs and records decisions.</dd>
                    </div>
                    <div>
                      <dt>Analyst</dt>
                      <dd>Manages the research focus and evidence.</dd>
                    </div>
                  </dl>
                  <Actions error={error}>
                    <button type="button" className="btn" onClick={() => show(null)}>
                      Cancel
                    </button>
                    <button className="btn primary">Create 30-day key</button>
                  </Actions>
                </fieldset>
              </form>
            ))}
        </Modal>
      )}
    </div>
  )
}
