import { useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  BookOpenCheck,
  Check,
  ChevronRight,
  ListChecks,
  Clock3,
  Rocket,
  TimerReset,
} from 'lucide-react'
import { checkpointDay, checkpoints } from '../lib/checkpoints'
import type { Decision, Evidence, Finding } from '../lib/types'
import { Modal, Empty, Chip, actions, iso, formatDate, formatCount, ErrorText } from './ui'
import { EvidenceList, type EvidenceProps } from './Evidence'

const decisionActions = { ...actions, dismiss: 'Dismiss' }
const statuses = {
  planned: { label: 'Planned', tone: 'neutral' },
  shipped: { label: 'Shipped', tone: 'watch' },
  reviewed: { label: 'Outcome recorded', tone: 'neutral' },
  held: { label: 'On hold', tone: 'neutral' },
  dismissed: { label: 'Dismissed', tone: 'neutral' },
  invalidated: { label: 'Invalidated', tone: 'negative' },
}

// Holds share the persisted dismissed status until their evidence is invalidated.
function displayStatus(d: Decision) {
  return d.action === 'hold' && d.status === 'dismissed' ? 'held' : d.status
}

function decisionTiming(d: Decision) {
  const schedule = checkpoints(d)
  if (!schedule.length)
    return d.status === 'planned' && d.due ? 'Due ' + formatDate(d.due) : formatDate(d.createdAt)
  const next = schedule.find((c) => !c.done && !c.missed)
  const missed = schedule.find((c) => c.missed)
  if (!next && !missed) return 'Follow-ups complete'
  return [
    missed && 'Day ' + missed.day + ' missed',
    next
      ? 'Day ' +
        next.day +
        (next.due ? ' due · ' : ' scheduled · ') +
        formatDate(new Date(next.when).toISOString())
      : 'Day 30 complete',
  ]
    .filter(Boolean)
    .join(' · ')
}

function outcomeLabel(d: Decision, date: string) {
  if (!d.shippedAt) return 'Outcome'
  const day = checkpointDay(d.shippedAt, Date.parse(date))
  return day ? 'Day ' + day + ' follow-up' : 'Early outcome'
}

function fields(form: HTMLFormElement) {
  return Object.fromEntries(Array.from(new FormData(form), ([k, v]) => [k, String(v).trim()]))
}
export function LogDecision({
  data,
  busy,
  act,
  finding,
  close,
  saved,
}: { finding: Finding; close: () => void; saved: () => void } & EvidenceProps) {
  const [choice, setChoice] = useState<Decision['action']>(finding.recommendation)
  const [error, setError] = useState('')
  const plan = !['hold', 'dismiss'].includes(choice)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    try {
      const f = fields(e.currentTarget)
      if (!plan && !f.notes) throw Error('Enter a reason for this decision.')
      if (plan && !(f.owner && f.hypothesis && f.test && f.metric))
        throw Error('Enter an owner, hypothesis, plan and success metric.')
      await act('decide', {
        findingId: finding.id,
        actionTaken: choice,
        owner: '',
        due: '',
        test: '',
        hypothesis: '',
        guardrail: '',
        metric: '',
        baseline: '',
        ...f,
      })
      saved()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <Modal overline={finding.theme} title="Log a decision" close={close} busy={busy}>
      <form onSubmit={submit}>
        <fieldset className="stack" disabled={busy}>
          <div className="decision-context">
            <b>{finding.title}</b>
            <p>{finding.summary}</p>
          </div>
          <label className="field">
            Decision
            <select
              value={choice}
              onChange={(e) => {
                setError('')
                setChoice(e.target.value as Decision['action'])
              }}
              data-first
            >
              {Object.entries(decisionActions).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {plan && (
            <>
              <div className="form-grid">
                <label className="field">
                  Owner
                  <input required name="owner" maxLength={70} defaultValue={data.user.name} />
                </label>
                <label className="field">
                  Due date
                  <input
                    required
                    name="due"
                    type="date"
                    defaultValue={data.workspace.product.due >= iso() ? data.workspace.product.due : iso(7)}
                  />
                </label>
              </div>
              <label className="field">
                Hypothesis
                <textarea
                  required
                  rows={2}
                  name="hypothesis"
                  defaultValue={finding.hypothesis}
                  maxLength={1200}
                />
              </label>
              <label className="field">
                Plan
                <textarea required rows={3} name="test" defaultValue={finding.test} maxLength={1200} />
              </label>
              <label className="field">
                Success metric
                <textarea rows={2} required name="metric" defaultValue={finding.metric} maxLength={1200} />
              </label>
              <label className="field">
                Baseline
                <input
                  name="baseline"
                  placeholder="Current value or how you’ll measure it"
                  maxLength={1200}
                />
              </label>
              <label className="field">
                Guardrail
                <textarea rows={2} name="guardrail" defaultValue={finding.guardrail} maxLength={1200} />
              </label>
            </>
          )}
          <label className="field">
            {plan ? 'Notes (optional)' : 'Reason'}
            <textarea
              rows={2}
              name="notes"
              placeholder="What would change your mind?"
              maxLength={1200}
              required={!plan}
            />
          </label>
          <p className="footnote muted">
            Saving records your review of this finding and its evidence. It won’t publish the brief.
          </p>
          <ErrorText message={error} />
          <div className="form-actions">
            <button className="btn" type="button" onClick={close}>
              Cancel
            </button>
            <button className="btn primary">
              <Check size={16} />
              {busy ? 'Saving…' : 'Save decision'}
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  )
}

export function Decisions({
  data,
  open,
  goBrief,
}: {
  data: EvidenceProps['data']
  open: (d: Decision) => void
  goBrief: () => void
}) {
  const w = data.workspace
  const [state, setState] = useState('all')
  const list = w.decisions
    .filter((d) => state === 'all' || displayStatus(d) === state)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  if (!w.decisions.length)
    return (
      <section className="panel">
        <Empty
          icon={<BookOpenCheck />}
          title="No decisions recorded"
          body="Review a finding in the brief, choose a next step, and track what changes after it ships."
        >
          <button className="btn primary" onClick={goBrief}>
            Open brief <ArrowRight size={15} />
          </button>
        </Empty>
      </section>
    )
  return (
    <section className="panel">
      <div className="section-row panel-top">
        <h2>Decision log</h2>
        <select
          className="compact"
          aria-label="Decision status"
          value={state}
          onChange={(e) => setState(e.target.value)}
        >
          <option value="all">All statuses</option>
          {Object.entries(statuses).map(([k, { label }]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {list.length ? (
        list.map((d) => (
          <button key={d.id} className="decision-row" onClick={() => open(d)}>
            <span className="decision-leading">
              <ListChecks size={20} />
            </span>
            <span className="decision-main">
              <b>{d.title}</b>
              <span>
                {[decisionActions[d.action], d.owner || d.reviewer, decisionTiming(d)]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
            <Chip {...statuses[displayStatus(d)]} />
            <ChevronRight size={16} />
          </button>
        ))
      ) : (
        <Empty
          title="Nothing here yet"
          body="Change the status to see more decisions."
          icon={<ListChecks />}
        />
      )}
    </section>
  )
}

function Checkpoints({ decision: d }: { decision: Decision }) {
  if (!d.shippedAt) return null
  return (
    <div className="checkpoints">
      {checkpoints(d).map(({ day, when, done, due, missed }) => {
        return (
          <div key={day}>
            {done ? <Check size={14} /> : <Clock3 size={14} />}{' '}
            <span>
              Day {day} · {formatDate(new Date(when).toISOString(), false, true)}
            </span>
            {done ? 'Complete' : missed ? 'Missed' : due ? 'Due' : 'Scheduled'}
          </div>
        )
      })}
    </div>
  )
}

export function DecisionDetail({
  data,
  index,
  busy,
  act,
  decision: d,
  close,
  view,
}: { decision: Decision; close: () => void; view: (e: Evidence) => void } & EvidenceProps) {
  const [phase, setPhase] = useState<'detail' | 'ship' | 'outcome'>('detail')
  const [error, setError] = useState('')
  const detailAction = useRef<HTMLButtonElement>(null)
  const previousPhase = useRef(phase)
  useLayoutEffect(() => {
    if (phase === 'detail' && previousPhase.current !== 'detail') detailAction.current?.focus()
    previousPhase.current = phase
  }, [phase])

  const canReview = data.user.role !== 'analyst'
  const canShip = d.status === 'planned' && d.action !== 'hold' && d.action !== 'dismiss'
  const canReadout = d.status === 'shipped' || d.status === 'reviewed'
  const status = statuses[displayStatus(d)].label
  const rows = index.getRows(d.evidenceIds)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    try {
      if (phase === 'ship') await act('ship', { id: d.id })
      else {
        const { numerator, denominator, ...values } = fields(e.currentTarget)
        if (!values.result || !values.followUp) throw Error('Enter a result and a next step.')
        if (!!numerator != !!denominator || Number(numerator) > Number(denominator))
          throw Error('Provide both counts, with the result no larger than the total.')
        await act('outcome', {
          id: d.id,
          ...values,
          ...(numerator ? { numerator: Number(numerator), denominator: Number(denominator) } : {}),
        })
      }
      change('detail')
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const change = (mode: typeof phase) => {
    setError('')
    setPhase(mode)
  }
  return (
    <Modal
      title={d.title}
      close={close}
      overline={d.status === 'dismissed' ? status : decisionActions[d.action] + ' · ' + status}
      busy={busy}
    >
      {phase === 'detail' ? (
        <div className="stack">
          <div className="muted">
            Logged by {d.reviewer} on {formatDate(d.createdAt)}
          </div>
          {d.status === 'invalidated' && (
            <ErrorText message="Supporting evidence changed or was removed. Revisit this decision with the current brief." />
          )}
          <dl className="pairs">
            {[
              ['Owner', d.owner],
              [d.shippedAt ? 'Original due date' : 'Due', d.due && formatDate(d.due)],
              ['Hypothesis', d.hypothesis],
              ['Plan', d.test],
              ['Metric', d.metric],
              ['Baseline', d.baseline],
              ['Guardrail', d.guardrail],
              ['Notes', d.notes],
              ['Shipped', d.shippedAt && formatDate(d.shippedAt)],
            ].map(
              ([k, v]) =>
                v && (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ),
            )}
          </dl>
          {canReadout && <Checkpoints decision={d} />}
          {d.reviews?.map((r, i) => (
            <div key={i} className="decision-context">
              <b>
                {outcomeLabel(d, r.date)} · {formatDate(r.date, true, true)}
              </b>
              <p>{r.result}</p>
              {r.denominator != null && r.numerator != null && (
                <p>
                  {r.numerator} of {r.denominator} · {((100 * r.numerator) / r.denominator).toFixed(1)}%
                </p>
              )}
              <p>
                <b>Next step</b> {r.followUp}
              </p>
            </div>
          ))}
          {canReview && canShip && (
            <button ref={detailAction} className="btn primary" onClick={() => change('ship')}>
              <Rocket size={15} /> Mark as shipped
            </button>
          )}
          {canReview && canReadout && (
            <button ref={detailAction} className="btn primary" onClick={() => change('outcome')}>
              <TimerReset size={15} /> Record outcome
            </button>
          )}
          {!!rows.length && (
            <details className="extra">
              <summary>{formatCount(rows.length, 'evidence record')}</summary>
              <EvidenceList entries={rows} index={index} view={view} />
            </details>
          )}
        </div>
      ) : (
        <form onSubmit={submit}>
          <fieldset className="stack" disabled={busy}>
            {phase === 'ship' ? (
              <p>
                Confirm this action was shipped today. The 7-day and 30-day follow-ups will be measured from
                now.
              </p>
            ) : (
              <>
                <p className="muted">{d.metric}</p>
                {d.shippedAt && !checkpointDay(d.shippedAt, Date.now()) && (
                  <p className="footnote">
                    Early outcomes stay in the log. Both follow-ups will still be scheduled.
                  </p>
                )}
                <label className="field">
                  Result
                  <textarea
                    rows={3}
                    autoFocus
                    name="result"
                    required
                    maxLength={1200}
                    placeholder="What happened? Include uncertainties."
                  />
                </label>
                <div className="form-grid">
                  <label className="field">
                    Result count (optional)
                    <input type="number" name="numerator" min="0" />
                  </label>
                  <label className="field">
                    Eligible total (optional)
                    <input type="number" name="denominator" min="1" />
                  </label>
                </div>
                <label className="field">
                  Next step
                  <textarea
                    rows={2}
                    required
                    name="followUp"
                    maxLength={1200}
                    placeholder="Keep, change, or stop?"
                  />
                </label>
              </>
            )}
            <ErrorText message={error} />
            <div className="form-actions">
              <button
                type="button"
                autoFocus={phase === 'ship'}
                className="btn"
                onClick={() => change('detail')}
              >
                Cancel
              </button>
              <button className="btn primary">
                {phase === 'ship' ? 'Confirm shipment' : 'Save outcome'}
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </Modal>
  )
}
