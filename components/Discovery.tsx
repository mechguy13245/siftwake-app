import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  ChevronDown,
  Clock3,
  Globe2,
  LoaderCircle,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Search,
  Settings2,
  TriangleAlert,
  Users2,
} from 'lucide-react'
import type { Act, Snapshot } from '../lib/types'
import { ErrorText, formatCount, formatDate, initials } from './ui'
import { SourceLink, checked, coverageLabels, domain, nextCheckLabel, sourceNames } from './research'
import { ResearchProgress } from './ResearchProgress'
import { Metrics } from './overview/Metrics'
import { CompetitorsView, CoverageView, InsightsView, SummaryView, UpdatesView } from './overview/views'
import styles from './Discovery.module.css'

type View = 'summary' | 'competitors' | 'updates' | 'insights' | 'coverage'
type Action = 'discover' | 'discoveryRefresh' | 'discoveryMonitor'
type Props = {
  data: Snapshot
  act: Act
  busy: boolean
  onSources?: () => void
  /** Opens the Competitors page. Without it, competitors open as a view here. */
  onCompetitors?: () => void
}

function suggestedWebsite(data: Snapshot) {
  if (data.workspace.discovery?.url) return data.workspace.discovery.url
  return (
    [data.workspace.product.question, data.workspace.product.name]
      .find((value) => /^(?:https?:\/\/)?[a-z\d](?:[a-z\d.-]*\.)[a-z]{2,}(?:\/\S*)?$/i.test(value.trim()))
      ?.trim() ?? ''
  )
}

/** Website research on the Overview: a welcome form before research, the monitoring dashboard after. */
export function Discovery(props: Props) {
  // A fresh instance per workspace, so drafts, errors, open panels and filters never carry over.
  return <Landscape key={props.data.workspace.id} {...props} />
}

function Landscape({ data, act, busy, onSources, onCompetitors }: Props) {
  const discovery = data.workspace.discovery
  const canEdit = data.user.role === 'owner'
  const id = useId()
  const [url, setUrl] = useState(() => suggestedWebsite(data))
  const [error, setError] = useState('')
  const [working, setWorking] = useState<Action | ''>('')
  const [view, setView] = useState<View>('summary')
  // A first search that failed has nothing to monitor, so settings open for a retry.
  const needsRetry = discovery?.status === 'failed' && !discovery.lastDiscovered
  const [panel, setPanel] = useState<'about' | 'settings' | null>(needsRetry ? 'settings' : null)
  const results = useRef<HTMLElement>(null)
  const tabs = useRef<HTMLDivElement>(null)
  const [reveal, setReveal] = useState(0)
  useEffect(() => {
    if (discovery?.url) setUrl(discovery.url)
  }, [discovery?.url])
  useEffect(() => {
    setPanel(needsRetry ? 'settings' : null)
  }, [needsRetry])
  useLayoutEffect(() => {
    const target = results.current
    if (!reveal || !target) return
    target.focus({ preventScroll: true })
    // When results start off screen or under a sticky top bar (phones), bring the view bar to the
    // top instead, so the chosen view and its tabs both stay visible.
    const { top } = target.getBoundingClientRect()
    const covered = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0
    if (top < covered || top > window.innerHeight * 0.6)
      (tabs.current ?? target).scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [reveal])
  const open = (next: View) => {
    setView(next)
    setReveal((count) => count + 1)
  }
  const run = async (action: Action, params?: Record<string, unknown>) => {
    setError('')
    setWorking(action)
    try {
      await act(action, params)
      if (action === 'discover') {
        setView('summary')
        setPanel(null)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not complete the website research. Please retry.')
    } finally {
      setWorking('')
    }
  }
  const scan = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void run('discover', { url: url.trim() })
  }
  const scanning = working === 'discover' || working === 'discoveryRefresh'

  const form = (
    <form onSubmit={scan} className={styles.form}>
      <label htmlFor={id + '-url'}>Your website</label>
      <div className={styles.formRow}>
        <div className={styles.urlField}>
          <Globe2 size={16} aria-hidden />
          <input
            id={id + '-url'}
            name="website"
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoComplete="url"
            spellCheck={false}
            required
            maxLength={2048}
            placeholder="your-product.com"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            disabled={busy}
            aria-describedby={id + '-hint'}
          />
        </div>
        <button type="submit" className="btn primary" disabled={busy || !url.trim()}>
          {working === 'discover' ? (
            <LoaderCircle size={16} className="spin" aria-hidden />
          ) : (
            <Search size={16} aria-hidden />
          )}
          {working === 'discover'
            ? 'Researching…'
            : discovery
              ? 'Find competitors again'
              : 'Research competitors'}
        </button>
      </div>
      <small id={id + '-hint'}>
        Research uses public websites and web search. Customer feedback and ads have separate source coverage.
      </small>
    </form>
  )

  if (!discovery)
    return (
      <section className={styles.welcome} aria-labelledby={id + '-heading'}>
        <div className={styles.welcomeMain}>
          <span className={styles.welcomeMark} aria-hidden>
            <Radio size={20} />
          </span>
          <h2 id={id + '-heading'}>See who’s building in your space</h2>
          <p className={styles.welcomeLead}>
            Start with your website. Siftwake finds your competitors and keeps watching their websites for
            changes.
          </p>
          {canEdit ? (
            form
          ) : (
            <p className={styles.ownerNote}>Ask a workspace owner to start website research.</p>
          )}
          <ErrorText message={error} />
        </div>
        {scanning ? (
          <div className={styles.welcomeProgress}>
            <ResearchProgress url={url} mode="research" />
          </div>
        ) : (
          <ol className={styles.steps} aria-label="What website research includes">
            {[
              {
                icon: Globe2,
                title: 'Understand your product',
                text: 'Reads your site for what you offer and who it serves.',
              },
              {
                icon: Users2,
                title: 'Find relevant competitors',
                text: 'Live web search, with the reason and sources for each match.',
              },
              {
                icon: Radio,
                title: 'Watch website changes',
                text: 'Scheduled checks compare their pages with a saved baseline.',
              },
            ].map((step) => (
              <li key={step.title}>
                <span className={styles.stepIcon} aria-hidden>
                  <step.icon size={16} />
                </span>
                <b>{step.title}</b>
                <span>{step.text}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    )

  const { profile } = discovery
  const locked = busy || needsRetry
  const ownSite = !scanning && !!profile.error
  const issue = !scanning && (!!discovery.error || discovery.status !== 'ready' || ownSite)
  const failed = issue && discovery.status === 'failed'
  const ownSiteNote = 'Your website couldn’t be read in the last check'
  const direct = discovery.competitors.filter((competitor) => competitor.relationship === 'direct').length
  const adjacent = discovery.competitors.length - direct
  const latestChange = discovery.changes.reduce(
    (latest, change) => (Date.parse(change.detectedAt) > Date.parse(latest) ? change.detectedAt : latest),
    discovery.changes[0]?.detectedAt ?? '',
  )
  const products = new Set(discovery.observations.map((item) => item.product.trim().toLowerCase())).size
  // `drop` is a leading word narrow screens hide; the button keeps its full accessible name.
  const views: { id: View; label: string; drop?: string }[] = [
    { id: 'summary', label: 'Summary' },
    ...(onCompetitors ? [] : [{ id: 'competitors' as const, label: 'Competitors' }]),
    { id: 'updates', label: 'Updates' },
    { id: 'insights', label: 'Product insights', drop: 'Product ' },
    { id: 'coverage', label: 'Coverage' },
  ]
  const showCompetitors = onCompetitors ?? (() => open('competitors'))
  // Run diagnostics are owner-only; the server omits them for other roles, and this guards the view too.
  const runs = canEdit ? data.diagnostics?.discoveryRuns : undefined
  const toggle = (next: 'about' | 'settings') => setPanel((current) => (current === next ? null : next))

  return (
    <section className={styles.discovery} aria-labelledby={id + '-heading'}>
      <div className={styles.band}>
        <span className={styles.mark} aria-hidden>
          {initials(profile.name)}
        </span>
        <div className={styles.bandBody}>
          <div className={styles.bandRow}>
            <div className={styles.title}>
              <h2 id={id + '-heading'}>{profile.name}</h2>
              <SourceLink url={profile.url} className={styles.site}>
                {domain(profile.url)}
              </SourceLink>
              {profile.category && (
                <span className={styles.category} title={profile.category}>
                  {profile.category}
                </span>
              )}
              <span className={styles.status} data-state={discovery.monitoring ? 'active' : 'paused'}>
                <span className={styles.dot} aria-hidden />
                {discovery.monitoring ? 'Monitoring enabled' : 'Monitoring paused'}
              </span>
            </div>
            {canEdit && (
              <div className={styles.actions}>
                <button
                  type="button"
                  className="btn"
                  disabled={locked}
                  onClick={() => void run('discoveryMonitor', { enabled: !discovery.monitoring })}
                >
                  {working === 'discoveryMonitor' ? (
                    <LoaderCircle size={15} className="spin" aria-hidden />
                  ) : discovery.monitoring ? (
                    <Pause size={15} aria-hidden />
                  ) : (
                    <Play size={15} aria-hidden />
                  )}
                  {discovery.monitoring ? 'Pause monitoring' : 'Resume monitoring'}
                </button>
                <button
                  type="button"
                  className="btn primary"
                  disabled={locked}
                  onClick={() => void run('discoveryRefresh')}
                >
                  <RefreshCw
                    size={15}
                    className={working === 'discoveryRefresh' ? 'spin' : undefined}
                    aria-hidden
                  />
                  Check for changes
                </button>
              </div>
            )}
          </div>
          <div className={styles.bandRow}>
            <div className={styles.meta}>
              <span>
                <strong>Last checked</strong> {checked(discovery.lastChecked)}
              </span>
              <span>
                <strong>Next check</strong>{' '}
                {discovery.monitoring
                  ? discovery.nextCheck
                    ? nextCheckLabel(discovery.nextCheck)
                    : 'Not scheduled'
                  : 'Paused'}
              </span>
            </div>
            <div className={styles.toggles}>
              <button
                type="button"
                aria-expanded={panel === 'about'}
                aria-controls={panel === 'about' ? id + '-panel' : undefined}
                onClick={() => toggle('about')}
              >
                About this product <ChevronDown size={13} aria-hidden />
              </button>
              {canEdit && (
                <button
                  type="button"
                  aria-expanded={panel === 'settings'}
                  aria-controls={panel === 'settings' ? id + '-panel' : undefined}
                  onClick={() => toggle('settings')}
                >
                  <Settings2 size={13} aria-hidden /> Research settings <ChevronDown size={13} aria-hidden />
                </button>
              )}
            </div>
          </div>
        </div>
        {panel === 'about' && (
          <div className={styles.panel} id={id + '-panel'}>
            <dl className={styles.about}>
              <div>
                <dt>Description</dt>
                <dd>{profile.summary}</dd>
              </div>
              <div>
                <dt>Category</dt>
                <dd>{profile.category}</dd>
              </div>
              {profile.audience && (
                <div>
                  <dt>Audience</dt>
                  <dd>{profile.audience}</dd>
                </div>
              )}
              {!!profile.citations?.length && (
                <div>
                  <dt>Sources</dt>
                  <dd className={styles.links}>
                    {profile.citations.map((citation) => (
                      <SourceLink key={citation.url} url={citation.url}>
                        {citation.title || 'Official source'}
                      </SourceLink>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
            {discovery.targetSource === 'indexed' && (
              <p className={styles.note}>
                Identified from indexed official sources. The direct page did not provide enough usable
                product information.
              </p>
            )}
          </div>
        )}
        {panel === 'settings' && canEdit && (
          <div className={styles.panel} id={id + '-panel'}>
            {form}
            <p className={styles.note}>
              Find competitors again runs a fresh web search. Scheduled checks revisit the saved websites.
            </p>
          </div>
        )}
      </div>

      <ErrorText message={error} />
      {scanning && (
        <ResearchProgress
          url={working === 'discoveryRefresh' ? discovery.url : url}
          mode={working === 'discoveryRefresh' ? 'monitoring' : 'research'}
        />
      )}
      {working === 'discoveryMonitor' && (
        <p className={styles.srOnly} role="status">
          Updating monitoring settings…
        </p>
      )}
      {failed && (
        <div className={styles.alert} role="status">
          <TriangleAlert size={15} aria-hidden />
          <strong>
            {ownSite
              ? ownSiteNote
              : discovery.lastDiscovered
                ? 'Website checks could not complete'
                : 'Research needs another try'}
          </strong>
          <button type="button" onClick={() => open('coverage')}>
            View details <ArrowRight size={13} aria-hidden />
          </button>
        </div>
      )}

      <Metrics
        items={[
          {
            id: 'competitors',
            value: discovery.competitors.length,
            label: 'Competitors',
            detail: discovery.competitors.length
              ? [direct && direct + ' direct', adjacent && adjacent + ' adjacent'].filter(Boolean).join(' · ')
              : 'None found yet',
            onSelect: showCompetitors,
          },
          {
            id: 'changes',
            value: discovery.changes.length,
            label: 'Website changes',
            detail: latestChange
              ? 'Latest ' + formatDate(latestChange)
              : discovery.lastDiscovered
                ? 'Since baseline ' + formatDate(discovery.lastDiscovered)
                : 'None recorded',
            onSelect: () => open('updates'),
          },
          {
            id: 'insights',
            value: discovery.observations.length,
            label: 'Product insights',
            detail: products ? 'Vendor claims · ' + formatCount(products, 'product') : 'None captured',
            onSelect: () => open('insights'),
          },
        ]}
      />

      <div className={styles.coverageRow}>
        <button type="button" className={styles.coverage} onClick={() => open('coverage')}>
          {/* Spaces keep the button's accessible name readable; flex layout ignores them. */}
          <span className={styles.coverageLabel}>Coverage</span>{' '}
          {discovery.coverage.map((source) => (
            <span key={source.id} className={styles.source} data-state={source.status}>
              <span className={styles.dot} aria-hidden />
              {sourceNames[source.id] + ' '}
              <span className={styles.sourceState}>
                {source.status === 'partial' ? 'Limited' : coverageLabels[source.status]}
              </span>{' '}
            </span>
          ))}
        </button>
        {issue && !failed && (
          <p className={styles.limited}>
            {ownSite ? ownSiteNote : 'Some research is unavailable'}
            <button type="button" onClick={() => open('coverage')}>
              View details <ArrowRight size={13} aria-hidden />
            </button>
          </p>
        )}
      </div>

      <div className={styles.tabs} ref={tabs} role="group" aria-label="Landscape views">
        {views.map((item) => (
          <button
            type="button"
            key={item.id}
            aria-pressed={view === item.id}
            aria-label={item.drop && item.label}
            onClick={() => open(item.id)}
          >
            {item.drop ? (
              <span>
                <span className={styles.drop}>{item.drop}</span>
                <span className={styles.kept}>{item.label.slice(item.drop.length)}</span>
              </span>
            ) : (
              item.label
            )}
            {item.id === 'coverage' && issue && <span className={styles.tabDot} aria-hidden />}
          </button>
        ))}
      </div>
      <section ref={results} className={styles.results} tabIndex={-1} aria-label="Landscape results">
        {view === 'summary' && (
          <SummaryView
            discovery={discovery}
            id={id}
            onCompetitors={showCompetitors}
            onUpdates={() => open('updates')}
            onInsights={() => open('insights')}
          />
        )}
        {view === 'competitors' && <CompetitorsView discovery={discovery} id={id} />}
        {view === 'updates' && <UpdatesView discovery={discovery} runs={runs} id={id} />}
        {view === 'insights' && <InsightsView discovery={discovery} id={id} />}
        {view === 'coverage' && (
          <CoverageView
            discovery={discovery}
            issue={issue}
            latestRun={runs?.[0]}
            onSources={onSources}
            id={id}
          />
        )}
      </section>

      <div className={styles.footer}>
        <p>
          <Clock3 size={13} aria-hidden />
          {data.user.local
            ? 'Automatic checks run while this local server is running.'
            : 'When monitoring is enabled, websites are checked daily. Timing depends on source availability.'}
        </p>
      </div>
    </section>
  )
}
