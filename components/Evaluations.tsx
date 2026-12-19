'use client'

import { useState } from 'react'
import { Activity, ChevronDown, Clock3, Database, History } from 'lucide-react'
import type { DiscoveryDiagnostics } from '@/lib/mastra/discovery'
import type { ResearchRun, Snapshot } from '@/lib/types'
import { runExportLabels, runFailureLabels, runOperationLabels, runStageLabels } from './research'
import { Chip, formatCount, formatDate, Modal } from './ui'
import './evaluations.css'

type Diagnostics = NonNullable<Snapshot['diagnostics']>
type DiscoveryRun = DiscoveryDiagnostics
const schedulers = { inngest: 'Inngest', vercel: 'Vercel', local: 'Local', off: 'Off' }
const outcomes: Record<DiscoveryRun['status'], { label: string; tone: string }> = {
  success: { label: 'Completed', tone: 'positive' },
  partial: { label: 'Partial', tone: 'mixed' },
  failed: { label: 'Failed', tone: 'negative' },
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

function Technical({
  traceId,
  exportState,
  codes = [],
}: {
  traceId: string
  exportState: ResearchRun['exportState']
  codes?: [name: string, value: string][]
}) {
  return (
    <details className="eval-technical">
      <summary>
        Technical details
        <ChevronDown className="ctrl-chevron" size={13} aria-hidden />
      </summary>
      <dl>
        {codes.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              <code>{value}</code>
            </dd>
          </div>
        ))}
        <div>
          <dt>Export</dt>
          <dd>{runExportLabels[exportState]}</dd>
        </div>
        <div>
          <dt>Trace ID</dt>
          <dd>
            <code>{traceId}</code>
          </dd>
        </div>
      </dl>
    </details>
  )
}

function stepNotes(stage: DiscoveryRun['stages'][number]) {
  const { acceptedCount, rejectedCount, failedPageCount } = stage.metrics
  return [
    acceptedCount !== undefined && formatCount(acceptedCount, 'competitor') + ' accepted',
    !!rejectedCount && formatCount(rejectedCount, 'unsupported detail') + ' left out',
    !!failedPageCount && formatCount(failedPageCount, 'page') + ' unreadable',
  ]
    .filter(Boolean)
    .join(' · ')
}

function DiscoveryRunItem({ run, open }: { run: DiscoveryRun; open: boolean }) {
  const outcome = outcomes[run.status]
  return (
    <li>
      <details className="eval-run" open={open || undefined}>
        <summary>
          <span className="eval-run-title">
            <b>{runOperationLabels[run.operation]}</b>
            <span>
              {formatDate(run.startedAt, true, true)} · {elapsed(run.durationMs)}
            </span>
          </span>
          <span className="eval-run-end">
            <Chip label={outcome.label} tone={outcome.tone} />
            <ChevronDown className="ctrl-chevron" size={14} aria-hidden />
          </span>
        </summary>
        <div className="eval-run-body">
          {run.failureCode && (
            <p className="eval-reason">
              {runFailureLabels[run.failureCode] ?? 'The run stopped unexpectedly'}
              {run.failureStage && ' · ' + runStageLabels[run.failureStage]}
            </p>
          )}
          {run.stages.length > 0 && (
            <ol className="eval-steps">
              {run.stages.map((stage, i) => (
                <li key={stage.stage + i} data-status={stage.status}>
                  <span className="eval-step-name">
                    {runStageLabels[stage.stage] ?? 'Unrecorded step'}
                    {stepNotes(stage) && <small>{stepNotes(stage)}</small>}
                  </span>
                  {stage.status === 'failed' && <Chip label="Failed" tone="negative" />}
                  <span className="eval-step-time">{elapsed(stage.durationMs)}</span>
                </li>
              ))}
            </ol>
          )}
          <Technical
            traceId={run.traceId}
            exportState={run.exportState}
            codes={[
              ...(run.failureCode ? [['Failure code', run.failureCode] as [string, string]] : []),
              ...(run.failureStage ? [['Stage', run.failureStage] as [string, string]] : []),
            ]}
          />
        </div>
      </details>
    </li>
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
                {formatDate(item.at, true, true)} · {formatCount(item.records, 'record')}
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
              <span className="eval-step-time">{elapsed(time)}</span>
            </div>
          ))}
          <p className="footnote">Each bar shows a stage’s share of the total duration.</p>
        </div>
        <Technical traceId={run.traceId} exportState={run.exportState} />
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
                  The 20 most recent runs. Source checks confirm each competitor is backed by its own website,
                  not that it is the best match for your business.
                </p>
                <ol className="eval-runs">
                  {diagnostics.discoveryRuns.map((run, index) => (
                    <DiscoveryRunItem key={run.traceId} run={run} open={index === 0} />
                  ))}
                </ol>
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
                <Technical traceId={latest.traceId} exportState={latest.exportState} />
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
