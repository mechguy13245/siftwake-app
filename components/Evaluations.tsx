'use client'

import { useState } from 'react'
import { Activity, ChevronDown, Clock3, Database, History } from 'lucide-react'
import type { ResearchRun, Snapshot } from '@/lib/types'
import { Chip, formatCount, formatDate, Modal } from './ui'
import './evaluations.css'

type Diagnostics = NonNullable<Snapshot['diagnostics']>
const schedulers = { inngest: 'Inngest', vercel: 'Vercel', local: 'Local', off: 'Off' }
const exportLabels = {
  local: 'No cloud export',
  flushed: 'Submitted to Mastra exporter',
  failed: 'Mastra export failed',
}
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 })
const elapsed = (ms: number) =>
  ms >= 1000 ? (ms / 1000).toFixed(2) + ' s' : ms > 0 && ms < 1 ? '<1 ms' : Math.round(ms) + ' ms'

/** Outcome of one evidence analysis run, shown in the summary and the trace history. */
function verdict(run: ResearchRun) {
  const passed = run.status === 'ok' && run.validation === 1
  return {
    passed,
    label: passed
      ? 'Validation passed · data checks'
      : run.status === 'error'
        ? 'Analysis failed'
        : 'Validation failed',
  }
}

function Verdict({ run }: { run: ResearchRun }) {
  const { passed, label } = verdict(run)
  return <Chip label={label} tone={passed ? 'positive' : 'negative'} />
}

function RunSummary({ run }: { run: ResearchRun }) {
  const { passed } = verdict(run)
  return (
    <div className="eval-summary">
      <div className="section-row">
        <span>
          {formatCount(run.records, 'record')} · {formatCount(run.findings, 'finding')}
        </span>
        <Verdict run={run} />
      </div>
      <dl className="eval-metrics">
        <div>
          <dt>Findings cited</dt>
          <dd>{passed && run.findings ? percent.format(run.citationCoverage) : '—'}</dd>
        </div>
        <div>
          <dt>Records classified</dt>
          <dd>{passed && run.records ? percent.format(run.classifiedShare) : '—'}</dd>
        </div>
        <div>
          <dt>With positive experiences</dt>
          <dd>{passed && run.findings ? percent.format(run.counterpointShare) : '—'}</dd>
        </div>
        <div>
          <dt>Total duration</dt>
          <dd>{elapsed(run.durationMs)}</dd>
        </div>
      </dl>
      <p className="footnote">
        {passed
          ? 'These checks verify citations and consistency. The percentages measure coverage. They cannot tell you whether the brief answers your question or a suggestion will work.'
          : 'No verified brief was saved for this run. Check the model and evidence, then rerun the analysis.'}
      </p>
    </div>
  )
}

function TraceHistory({ runs, close }: { runs: ResearchRun[]; close: () => void }) {
  const [selected, setSelected] = useState(runs[0].traceId)
  const run = runs.find((r) => r.traceId === selected) ?? runs[0]
  const stages = [
    ['Analysis', run.analysisMs],
    ['Validation', run.validationMs],
    ['Evaluation', run.evaluationMs],
  ] as const
  return (
    <Modal title="Trace history" overline="AI evaluations" close={close}>
      <div className="stack">
        <label className="field">
          Analysis run
          <select data-first value={run.traceId} onChange={(e) => setSelected(e.target.value)}>
            {runs.map((item, i) => (
              <option key={item.traceId} value={item.traceId}>
                {i === 0 ? 'Latest · ' : ''}
                {formatDate(item.at, true, true)} · {item.traceId.slice(0, 8)}
              </option>
            ))}
          </select>
        </label>
        <RunSummary run={run} />
        <div className="eval-stages">
          <h3>Stage timing</h3>
          {stages.map(([name, time]) => (
            <div key={name} className="eval-stage">
              <span>{name}</span>
              <span aria-hidden className="eval-track">
                <span style={{ width: Math.min(100, (100 * time) / Math.max(run.durationMs, 1)) + '%' }} />
              </span>
              <span className="mono">{elapsed(time)}</span>
            </div>
          ))}
          <p className="footnote">Each bar shows a stage’s share of the total duration.</p>
        </div>
        <div className="eval-trace">
          <div className="section-row">
            <strong>Trace ID</strong>
            <Chip
              tone={run.exportState === 'failed' ? 'negative' : 'neutral'}
              label={exportLabels[run.exportState]}
            />
          </div>
          <code className="mono">{run.traceId}</code>
          {run.exportState === 'flushed' && (
            <p className="footnote">Use this ID in Mastra to confirm receipt.</p>
          )}
        </div>
      </div>
    </Modal>
  )
}

export function Evaluations({ diagnostics, sample }: { diagnostics: Diagnostics; sample: boolean }) {
  const [open, setOpen] = useState(false)
  const runs = [...diagnostics.runs].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  const latest = runs[0]
  const history =
    diagnostics.history === 'supabase'
      ? 'Supabase'
      : diagnostics.history === 'unavailable'
        ? 'Unavailable'
        : diagnostics.supabase
          ? 'Workspace fallback'
          : 'Workspace'
  const services = [
    { icon: Activity, name: 'Mastra Cloud', value: diagnostics.mastra ? 'Configured' : 'Not configured' },
    { icon: Activity, name: 'Mastra Gateway', value: diagnostics.gateway ? 'Configured' : 'Not configured' },
    { icon: Database, name: 'Trace history', value: history },
    { icon: Clock3, name: 'Scheduler', value: schedulers[diagnostics.scheduler] },
  ]
  return (
    <section className="eval-panel" aria-labelledby="evaluation-title">
      <details className="ctrl-disclosure">
        <summary>
          <span className="ctrl-disclosure-label">
            <b id="evaluation-title">AI evaluations</b>
            <small>
              {latest
                ? 'Latest analysis ' + formatDate(latest.at, true, true)
                : diagnostics.discoveryRuns?.length
                  ? formatCount(diagnostics.discoveryRuns.length, 'website research run')
                  : 'No runs recorded yet'}
            </small>
          </span>
          <span className="eval-summary-end">
            {latest && <Verdict run={latest} />}
            <ChevronDown className="ctrl-chevron" size={16} aria-hidden />
          </span>
        </summary>
        <div className="eval-body">
          <section className="eval-section" aria-labelledby="discovery-evaluation-title">
            <h3 id="discovery-evaluation-title">Website discovery and monitoring</h3>
            {diagnostics.discoveryRuns?.length ? (
              <>
                <p className="footnote">
                  Latest 20 runs. Source checks verify grounding, not whether a competitor is the best match
                  for your business.
                </p>
                <div className="eval-runs">
                  {diagnostics.discoveryRuns.map((run, index) => (
                    <details key={run.traceId} className="eval-discovery-run" open={index === 0 || undefined}>
                      <summary>
                        <span>
                          {run.operation === 'discovery' ? 'Competitor search' : 'Website monitoring'} ·{' '}
                          {formatDate(run.startedAt, true, true)} · {run.status} · {elapsed(run.durationMs)}
                        </span>
                        <ChevronDown className="ctrl-chevron" size={14} aria-hidden />
                      </summary>
                      <div className="stack">
                        {run.failureCode && (
                          <p>
                            Reason: <code>{run.failureCode}</code>
                            {run.failureStage && (
                              <>
                                {' '}
                                · Stage: <code>{run.failureStage}</code>
                              </>
                            )}
                          </p>
                        )}
                        <ul>
                          {run.stages.map((stage, i) => (
                            <li key={stage.stage + i}>
                              {stage.stage.replaceAll('_', ' ')}: {stage.status} · {elapsed(stage.durationMs)}
                              {stage.metrics.acceptedCount !== undefined && (
                                <> · {stage.metrics.acceptedCount} accepted competitors</>
                              )}
                              {stage.metrics.rejectedCount ? (
                                <> · {stage.metrics.rejectedCount} unsupported details omitted</>
                              ) : null}
                              {stage.metrics.failedPageCount ? (
                                <> · {stage.metrics.failedPageCount} unreadable pages</>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                        <p>
                          {exportLabels[run.exportState]} · <code>{run.traceId}</code>
                        </p>
                        {run.exportState === 'flushed' && (
                          <p className="footnote">Use this ID in Mastra to confirm receipt.</p>
                        )}
                      </div>
                    </details>
                  ))}
                </div>
              </>
            ) : (
              <p className="eval-empty">No website research has run in this workspace yet.</p>
            )}
          </section>
          <section className="eval-section" aria-labelledby="analysis-evaluation-title">
            <div className="section-row">
              <h3 id="analysis-evaluation-title">Evidence analysis</h3>
              {latest && (
                <button
                  type="button"
                  className="btn small"
                  aria-haspopup="dialog"
                  onClick={() => setOpen(true)}
                >
                  <History size={15} aria-hidden /> Trace history
                </button>
              )}
            </div>
            {latest ? (
              <>
                <div className="eval-caption">
                  Latest run · {formatDate(latest.at, true, true)}
                  {sample && ' · Sample data'}
                </div>
                <RunSummary run={latest} />
                {latest.exportState === 'failed' && (
                  <p className="eval-error">
                    Mastra export failed for this run. Check the server configuration.
                  </p>
                )}
              </>
            ) : (
              <p className="eval-empty">
                {diagnostics.history === 'unavailable'
                  ? 'Trace history is unavailable. Check the storage connection.'
                  : 'Run an analysis from the decision brief to see validation results and stage timing.'}
              </p>
            )}
          </section>
          <dl className="eval-services">
            {services.map(({ icon: Icon, name, value }) => (
              <div key={name}>
                <dt>
                  <Icon size={14} aria-hidden />
                  {name}
                </dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </details>
      {open && latest && <TraceHistory runs={runs} close={() => setOpen(false)} />}
    </section>
  )
}
