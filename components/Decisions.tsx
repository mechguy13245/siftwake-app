import { inScope } from '../lib/brief'
import { useLayoutEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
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
import type { Decision, DecisionRecord, Evidence, Finding } from '../lib/types'
import { actionIcons, shortDate } from './analysisView'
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
function displayStatus(d: DecisionRecord) {
  return d.action === 'hold' && d.status === 'dismissed' ? 'held' : d.status
}

function decisionTiming(d: Decision) {
  const schedule = checkpoints(d)
  if (!schedule.length)
    return d.status === 'planned' && d.due
      ? (d.action === 'watch' ? 'Check in ' : d.action === 'interview' ? 'Interview by ' : 'Due ') +
          shortDate(d.due)
      : 'Logged ' + shortDate(d.createdAt)
  const next = schedule.find((c) => !c.done && !c.missed)
  const missed = schedule.find((c) => c.missed)
  if (!next && !missed) return 'Follow-ups complete'
  return [
    missed && 'Day ' + missed.day + ' missed',
    next
      ? 'Day ' +
        next.day +
        (next.due ? ' due · ' : ' scheduled · ') +
        shortDate(new Date(next.when).toISOString())
      : 'Day 30 complete',
  ]
    .filter(Boolean)
    .join(' · ')
}

// Lifecycle steps for plans: decided, then shipped (tests only), then a recorded result.
function stages(d: Decision) {
  if (d.status === 'invalidated' || d.action === 'hold' || d.action === 'dismiss') return []
  const result = d.reviews?.at(-1)
  return [
    { label: 'Decided · ' + shortDate(d.createdAt), done: true },
    ...(d.action === 'test'
      ? [
          {
            label: d.shippedAt ? 'Shipped · ' + shortDate(d.shippedAt) : 'Not shipped',
            done: !!d.shippedAt,
          },
        ]
      : []),
    {
      label: result
        ? (d.action === 'test' ? 'Outcome · ' : 'Check-in · ') + shortDate(result.date)
        : d.action === 'test'
          ? 'No outcome yet'
          : 'No check-in yet',
      done: !!result,
    },
  ]
}

function outcomeLabel(d: DecisionRecord, date: string) {
  if (d.action === 'watch') return 'Monitoring check-in'
  if (d.action === 'interview') return 'Interview check-in'
  if (!d.shippedAt) return 'Outcome'
  const day = checkpointDay(d.shippedAt, Date.parse(date))
  return day ? 'Day ' + day + ' follow-up' : 'Early outcome'
}

function fields(form: HTMLFormElement) {
  return Object.fromEntries(Array.from(new FormData(form), ([k, v]) => [k, String(v).trim()]))
}
type EditorProps = Pick<EvidenceProps, 'data' | 'busy' | 'act'> & {
  finding?: Finding
  decision?: Decision
  close: () => void
  saved: () => void
}

export function LogDecision({ finding, ...props }: EditorProps & { finding: Finding }) {
  return (
    <Modal overline={finding.theme} title="Log a decision" close={props.close} busy={props.busy}>
      <DecisionEditor finding={finding} {...props} />
    </Modal>
  )
}

const planLabel = {
  test: 'Plan',
  interview: 'Who to interview',
  watch: 'What to monitor',
  hold: '',
  dismiss: '',
}

function DecisionEditor({ data, busy, act, finding, decision, close, saved }: EditorProps) {
  const [choice, setChoice] = useState<Decision['action']>(
    decision?.action ?? (finding && inScope(data.workspace, finding) ? finding.recommendation : 'hold'),
  )
  const [error, setError] = useState('')
  const [draft, setDraft] = useState<Record<string, string>>({})
  const plan = choice !== 'hold' && choice !== 'dismiss'
  const experiment = decision?.action === 'test' ? decision : finding
  const due = data.workspace.product.due
  function field(name: string, initial = '') {
    // Owner and rationale follow the decision. Dates and plans can differ between options.
    const key = name === 'owner' || name === 'notes' ? name : choice + '.' + name
    return {
      name,
      value: draft[key] ?? initial,
      onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        setDraft({ ...draft, [key]: e.target.value }),
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    try {
      const f = fields(e.currentTarget)
      if (!plan && !f.notes) throw Error('Enter a reason for this decision.')
      if (plan && !(f.owner && f.test)) throw Error('Enter an owner and a plan.')
      if (choice === 'test' && !(f.hypothesis && f.metric))
        throw Error('Enter a hypothesis and success metric.')
      const values = { ...f, actionTaken: choice }
      if (decision) await act('correctDecision', { id: decision.id, ...values })
      else await act('decide', { findingId: finding!.id, ...values })
      saved()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <form onSubmit={submit}>
      <fieldset className="stack" disabled={busy}>
        {finding && !decision && (
          <div className="decision-context">
            <b>{inScope(data.workspace, finding) ? finding.title : finding.theme}</b>
            {!inScope(data.workspace, finding) && (
              <p>This topic falls outside the current question or market.</p>
            )}
            <p>{finding.summary}</p>
          </div>
        )}
        <label className="field">
          Decision
          <select
            value={choice}
            onChange={(e) => {
              setError('')
              setChoice(e.target.value as Decision['action'])
            }}
            data-first
            autoFocus={!!decision}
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
                <input required maxLength={70} {...field('owner', decision?.owner || data.user.name)} />
              </label>
              <label className="field">
                {choice === 'watch' ? 'Next check-in' : choice === 'interview' ? 'Interview by' : 'Due date'}
                <input
                  required
                  type="date"
                  {...field(
                    'due',
                    (decision?.action === choice && decision.due) || (due >= iso() ? due : iso(7)),
                  )}
                />
              </label>
            </div>
            {choice === 'test' && (
              <label className="field">
                Hypothesis
                <textarea
                  required
                  rows={2}
                  maxLength={1200}
                  {...field('hypothesis', experiment?.hypothesis)}
                />
              </label>
            )}
            <label className="field">
              {planLabel[choice]}
              <textarea
                required
                rows={3}
                maxLength={1200}
                placeholder={
                  choice === 'watch'
                    ? 'Which signals will you track, and how often?'
                    : choice === 'interview'
                      ? 'Describe the people to speak with and what you want to learn.'
                      : undefined
                }
                {...field(
                  'test',
                  decision?.action === choice ? decision.test : choice === 'test' ? finding?.test : '',
                )}
              />
            </label>
            {choice === 'test' && (
              <>
                <label className="field">
                  Success metric
                  <textarea rows={2} required maxLength={1200} {...field('metric', experiment?.metric)} />
                </label>
                <label className="field">
                  Baseline
                  <input
                    placeholder="Current value or how you’ll measure it"
                    maxLength={1200}
                    {...field('baseline', decision?.action === 'test' ? decision.baseline : '')}
                  />
                </label>
                <label className="field">
                  What to protect
                  <textarea rows={2} maxLength={1200} {...field('guardrail', experiment?.guardrail)} />
                </label>
                {decision?.action === 'test' && decision.shippedAt && (
                  <label className="field">
                    Launch date (UTC)
                    <input type="date" max={iso()} {...field('shippedAt', decision.shippedAt.slice(0, 10))} />
                    <span className="footnote">
                      Clear the date to undo shipment and move results to history.
                    </span>
                  </label>
                )}
              </>
            )}
          </>
        )}
        <label className="field">
          {plan ? 'Reason (optional)' : 'Reason'}
          <textarea
            rows={2}
            placeholder="What led to this choice?"
            maxLength={1200}
            required={!plan}
            {...field('notes', decision?.notes)}
          />
        </label>
        <p className="footnote muted">
          {decision
            ? 'The previous choice stays in correction history. Changing the decision type also moves earlier results there.'
            : 'Saving records your review of this finding and its evidence.'}
          {data.workspace.approved && ' The brief will return to Draft.'}
        </p>
        <ErrorText message={error} />
        <div className="form-actions">
          <button className="btn" type="button" onClick={close}>
            Cancel
          </button>
          <button className="btn primary">
            <Check size={16} />
            {busy ? 'Saving…' : decision ? 'Save correction' : 'Save decision'}
          </button>
        </div>
      </fieldset>
    </form>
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
  const themes = new Map(w.analysis?.findings.map((f) => [f.id, f.theme]))
  if (!w.decisions.length)
    return (
      <section className="panel">
        <Empty
          headingLevel={2}
          icon={<BookOpenCheck />}
          title="No decisions recorded"
          body={
            data.workspace.analysis?.findings.length
              ? 'Choose a finding in your decision brief, then track the action and what happened here.'
              : 'Start with customer feedback. Your decision brief will help you choose what to test, investigate or watch.'
          }
        >
          <ol className="research-steps">
            <li>
              <BookOpenCheck size={17} />
              <b>Log a decision</b>
              <span>Test, interview, watch or hold</span>
            </li>
            <li>
              <Rocket size={17} />
              <b>Ship the test</b>
              <span>Day 7 and day 30 follow-ups start</span>
            </li>
            <li>
              <TimerReset size={17} />
              <b>Record the outcome</b>
              <span>Results stay with the evidence</span>
            </li>
          </ol>
          <button className="btn primary" onClick={goBrief}>
            Open brief <ArrowRight size={15} />
          </button>
        </Empty>
      </section>
    )
  return (
    <section className="panel decision-log">
      <div className="section-row panel-top">
        <div className="row">
          <h2>Decision log</h2>
          <span className="count">{list.length}</span>
        </div>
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
        <>
          <div className="decision-head" aria-hidden>
            <span>Decision</span>
            <span>Owner</span>
            <span>Timing</span>
            <span>Status</span>
          </div>
          {list.map((d) => {
            const Icon = actionIcons[d.action]
            const steps = stages(d)
            const meta =
              decisionActions[d.action] + ' · ' + (themes.get(d.findingId) ?? 'Not in the current brief')
            const owner = d.owner || d.reviewer
            const timing = decisionTiming(d)
            const status = statuses[displayStatus(d)]
            const updated = !!d.evidenceChanges?.length
            const corrected = !!d.corrections?.length
            return (
              <button key={d.id} className="decision-row" onClick={() => open(d)}>
                <span className="decision-leading" data-action={d.action}>
                  <Icon size={17} />
                </span>
                <span className="decision-main">
                  <b>{d.title}</b>
                  <span className="decision-meta">
                    <span>{meta}</span>
                    {updated && <span className="decision-flag">Evidence updated</span>}
                    {corrected && <span className="decision-flag">Corrected</span>}
                  </span>
                </span>
                <span className="decision-when">
                  <span className="decision-owner">{owner}</span>
                  <span className="decision-timing">{timing}</span>
                </span>
                <span className="decision-state">
                  {!!steps.length && (
                    <span
                      className="decision-stages"
                      aria-hidden
                      title={steps.map((step) => step.label).join(' → ')}
                    >
                      {steps.map((step, i) => (
                        <i key={i} data-done={step.done || undefined} />
                      ))}
                    </span>
                  )}
                  <Chip {...status} />
                </span>
                <ChevronRight size={16} />
              </button>
            )
          })}
        </>
      ) : (
        <Empty title="Nothing here yet" body="No decisions have this status." icon={<ListChecks />}>
          <button className="btn" onClick={() => setState('all')}>
            Show all decisions
          </button>
        </Empty>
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

function DecisionValues({ decision: d }: { decision: DecisionRecord }) {
  const experiment = d.action === 'test'
  const dueLabel =
    d.action === 'watch'
      ? 'Next check-in'
      : d.action === 'interview'
        ? 'Interview by'
        : d.shippedAt
          ? 'Original due date'
          : 'Due'
  return (
    <dl className="pairs">
      {[
        ['Reason', d.notes],
        ['Owner', d.owner],
        [dueLabel, d.due && formatDate(d.due)],
        ['Hypothesis', experiment && d.hypothesis],
        [planLabel[d.action], planLabel[d.action] && d.test],
        ['Metric', experiment && d.metric],
        ['Baseline', experiment && d.baseline],
        ['What to protect', experiment && d.guardrail],
        ['Shipped', experiment && d.shippedAt && formatDate(d.shippedAt)],
      ].map(
        ([k, v]) =>
          v && (
            <div key={String(k)}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ),
      )}
    </dl>
  )
}

function Reviews({ decision: d }: { decision: DecisionRecord }) {
  return d.reviews?.map((r, i) => (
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
      {r.followUp && (
        <p>
          <b>Next step</b> {r.followUp}
        </p>
      )}
      {r.nextDue && <p>Next check-in · {formatDate(r.nextDue)}</p>}
    </div>
  ))
}

type Phase = 'detail' | 'ship' | 'outcome' | 'checkin' | 'correct'

export function DecisionDetail({
  data,
  index,
  busy,
  act,
  decision: d,
  close,
  view,
  reviewFinding,
}: {
  decision: Decision
  close: () => void
  view: (e: Evidence) => void
  reviewFinding?: (finding: Finding) => void
} & EvidenceProps) {
  const [phase, setPhase] = useState<Phase>('detail')
  const [error, setError] = useState('')
  const detailAction = useRef<HTMLButtonElement>(null)
  const correctAction = useRef<HTMLButtonElement>(null)
  const previousPhase = useRef(phase)
  useLayoutEffect(() => {
    if (phase === 'detail' && previousPhase.current !== 'detail') {
      const target = previousPhase.current === 'correct' ? correctAction : detailAction
      target.current?.focus()
    }
    previousPhase.current = phase
  }, [phase])

  const invalidated = d.status === 'invalidated'
  const canReview = data.user.role !== 'analyst' && !invalidated
  const canShip = d.action === 'test' && d.status === 'planned'
  const canReadout = d.action === 'test' && (d.status === 'shipped' || d.status === 'reviewed')
  const canCheck = d.action === 'interview' || d.action === 'watch'
  const status = statuses[displayStatus(d)].label
  const rows = index.getRows(d.evidenceIds)
  const finding = data.workspace.analysis?.findings.find((f) => f.id === d.findingId)
  const checkin = phase === 'checkin'
  const steps = stages(d)
  const goal = checkin ? d.test : d.metric

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    try {
      const { numerator, denominator, ...values } = fields(e.currentTarget)
      if (phase === 'ship') await act('ship', { id: d.id, shippedAt: values.shippedAt })
      else {
        if (!values.result || (!checkin && !values.followUp))
          throw Error(checkin ? 'Enter a check-in note.' : 'Enter a result and a next step.')
        if (!!numerator !== !!denominator || Number(numerator) > Number(denominator))
          throw Error('Provide both counts, with the result no larger than the total.')
        await act(checkin ? 'checkin' : 'outcome', {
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
  const change = (mode: Phase) => {
    setError('')
    setPhase(mode)
  }
  const back = () => change('detail')
  return (
    <Modal
      title={phase === 'correct' ? 'Correct decision' : d.title}
      close={close}
      overline={d.status === 'dismissed' ? status : decisionActions[d.action] + ' · ' + status}
      busy={busy}
    >
      {phase === 'detail' ? (
        <div className="stack">
          <div className="decision-summary">
            {!!steps.length && (
              <ol className="decision-steps">
                {steps.map((step, i) => (
                  <li key={i} data-done={step.done || undefined}>
                    {step.label}
                  </li>
                ))}
              </ol>
            )}
            <p>
              {finding ? finding.theme : 'Not in the current brief'} · Logged by {d.reviewer} on{' '}
              {formatDate(d.createdAt)}
            </p>
          </div>
          {invalidated && (
            <ErrorText message="Supporting evidence changed or was removed. The original plan, reason and results were cleared to protect source content." />
          )}
          {!!d.evidenceChanges?.length && (
            <div className="decision-context">
              <b>Evidence updated</b>
              {d.evidenceChanges.map((change, i) => {
                const row = rows.find((entry) => entry.id === change.evidenceId)
                return (
                  <p key={i}>
                    {change.fields.join(', ')} · Revision {change.revision} · {formatDate(change.at)}{' '}
                    {row && (
                      <button type="button" className="text-action" onClick={() => view(row)}>
                        View {row.product} record
                      </button>
                    )}
                  </p>
                )
              })}
            </div>
          )}
          {(invalidated || !!d.evidenceChanges?.length) &&
            (finding && reviewFinding ? (
              <button type="button" className="btn" onClick={() => reviewFinding(finding)}>
                Review current finding <ArrowRight size={15} />
              </button>
            ) : (
              !finding && <p className="muted">The current brief has no matching finding.</p>
            ))}
          {canReview && (
            <div className="row">
              {canShip && (
                <button ref={detailAction} className="btn primary" onClick={() => change('ship')}>
                  <Rocket size={15} /> Mark as shipped
                </button>
              )}
              {canReadout && (
                <button ref={detailAction} className="btn primary" onClick={() => change('outcome')}>
                  <TimerReset size={15} /> Record outcome
                </button>
              )}
              {canCheck && (
                <button ref={detailAction} className="btn primary" onClick={() => change('checkin')}>
                  <TimerReset size={15} /> Record check-in
                </button>
              )}
              <button ref={correctAction} className="btn" onClick={() => change('correct')}>
                Correct decision
              </button>
            </div>
          )}
          {canReadout && <Checkpoints decision={d} />}
          {!invalidated && <DecisionValues decision={d} />}
          <Reviews decision={d} />
          {!!d.corrections?.length && (
            <details className="extra">
              <summary>Correction history ({d.corrections.length})</summary>
              <div className="stack">
                {d.corrections.map(({ at, by, previous }, i) => (
                  <div key={i} className="stack">
                    <b>
                      {decisionActions[previous.action]} · Corrected by {by} on {formatDate(at, true, true)}
                    </b>
                    <DecisionValues decision={previous} />
                    <Reviews decision={previous} />
                  </div>
                ))}
              </div>
            </details>
          )}
          {!!rows.length && (
            <details className="extra">
              <summary>{formatCount(rows.length, 'evidence record')}</summary>
              <EvidenceList entries={rows} index={index} view={view} />
            </details>
          )}
        </div>
      ) : phase === 'correct' ? (
        <DecisionEditor
          data={data}
          act={act}
          busy={busy}
          decision={d}
          finding={finding}
          close={back}
          saved={back}
        />
      ) : (
        <form onSubmit={submit}>
          <fieldset className="stack" disabled={busy}>
            {phase === 'ship' ? (
              <>
                <label className="field">
                  Launch date (UTC)
                  <input required type="date" name="shippedAt" defaultValue={iso()} max={iso()} />
                </label>
                <p className="footnote">The 7-day and 30-day follow-ups start from this date.</p>
              </>
            ) : (
              <>
                {goal && (
                  <div className="decision-context">
                    <b>{checkin ? planLabel[d.action] : 'Success metric'}</b>
                    <p>{goal}</p>
                  </div>
                )}
                {!checkin && d.shippedAt && !checkpointDay(d.shippedAt, Date.now()) && (
                  <p className="footnote">
                    Early outcomes stay in the log. Both follow-ups will still be scheduled.
                  </p>
                )}
                <label className="field">
                  {checkin ? (d.action === 'watch' ? 'What changed?' : 'What did you learn?') : 'Result'}
                  <textarea
                    rows={3}
                    autoFocus
                    name="result"
                    required
                    maxLength={1200}
                    placeholder={
                      checkin
                        ? 'Add a short note without personal details.'
                        : 'What happened? Include uncertainties.'
                    }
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
                  Next step{checkin && ' (optional)'}
                  <textarea
                    rows={2}
                    required={!checkin}
                    name="followUp"
                    maxLength={1200}
                    placeholder={checkin ? 'What will you look into next?' : 'Keep, change, or stop?'}
                  />
                </label>
                {checkin && (
                  <label className="field">
                    Next check-in (optional)
                    <input
                      name="nextDue"
                      type="date"
                      min={iso()}
                      defaultValue={d.action === 'watch' ? iso(7) : ''}
                    />
                    <span className="footnote">
                      Leave blank to finish without scheduling another check-in.
                    </span>
                  </label>
                )}
              </>
            )}
            {data.workspace.approved && <p className="footnote">Saving will return the brief to Draft.</p>}
            <ErrorText message={error} />
            <div className="form-actions">
              <button type="button" autoFocus={phase === 'ship'} className="btn" onClick={back}>
                Cancel
              </button>
              <button className="btn primary">
                {phase === 'ship' ? 'Confirm shipment' : checkin ? 'Save check-in' : 'Save outcome'}
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </Modal>
  )
}
