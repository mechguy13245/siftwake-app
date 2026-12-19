'use client'
import { useState, type FormEvent } from 'react'
import { ArrowRight, Check, FlaskConical, Play, RotateCcw } from 'lucide-react'
import type { Act, RecordInput, Snapshot } from '../lib/types'
import { ErrorText, Modal } from './ui'
import './rehearsal.css'

type Props = { data: Snapshot; act: Act; busy: boolean }
type Task = { observed: boolean; preview: boolean }
type Response = { correct: boolean; answer: string; date: string; id: string }
const checks = [
  ['Hotel booking', 'Check-in on January 12', true],
  ['Travel insurance', 'Coverage from January 12 to 20', true],
  ['Visa application draft', 'Arrival listed as January 12', true],
  ['Return flight', 'Departure on January 20', false],
] as const

/** The fictional usability task available to a named study, if any. */
export function rehearsalStudy(name: string) {
  const study = name.trim().toLowerCase()
  return study === 'vidlash' ? 'video' : study === 'gateleaf' ? 'travel' : undefined
}

// The facilitator keeps the device. No names, raw interviews, files, payment
// details or travel documents are needed for either observed task.
export function Rehearsal({ data, act, busy }: Props) {
  const { product, demo } = data.workspace
  const [open, setOpen] = useState(false)
  const study = rehearsalStudy(product.name)
  if (demo || !study) return null
  const travel = study === 'travel'
  const title = travel ? 'Trip change checklist' : 'Correction costs'
  return (
    <div className="panel rehearsal">
      <span className="rehearsal-icon">
        <FlaskConical size={18} aria-hidden />
      </span>
      <div className="rehearsal-copy">
        <h3>{title}</h3>
        <p>Practice a task with fictional data or record an authorized usability observation.</p>
      </div>
      <button className="btn" disabled={busy} type="button" onClick={() => setOpen(true)}>
        <Play size={15} aria-hidden />
        Open task
      </button>
      {open && (
        <Session
          data={data}
          act={act}
          busy={busy}
          close={() => setOpen(false)}
          travel={travel}
          title={title}
        />
      )}
    </div>
  )
}

function Session({
  data,
  act,
  busy,
  close,
  travel,
  title,
}: Props & { close: () => void; travel: boolean; title: string }) {
  const [task, start] = useState<Task>()
  const [response, answer] = useState<Response>()
  const [savingError, fail] = useState('')
  const [saved, finish] = useState(false)
  const [mode, changeMode] = useState('practice')
  const [assistance, setHelp] = useState('')
  const [chosen, choose] = useState<number[]>([])
  const [unanswered, setUnanswered] = useState(false)
  const manual = data.workspace.sources.find((s) => s.id === 'manual')
  const variant = task?.preview ? 'B' : 'A'
  const observed = task?.observed
  const preview = task?.preview
  const passed = response?.correct && assistance === 'unaided'
  const record: RecordInput | undefined =
    response && assistance && observed
      ? {
          product: data.workspace.product.name,
          kind: 'event',
          date: response.date,
          externalId: 'session-' + response.id,
          country: data.workspace.product.country,
          language: 'en',
          numerator: passed ? 1 : 0,
          denominator: 1,
          text: [
            'Observed usability simulation ' +
              variant +
              ' with fictional ' +
              (travel ? 'flight dates.' : 'credit costs.'),
            travel
              ? response.correct
                ? 'Identified every affected booking and document.'
                : 'Could not identify the exact set of affected bookings and documents.'
              : response.correct
                ? 'Correctly predicted the debit for a scene correction.'
                : 'Could not predict the debit for a scene correction.',
            assistance === 'unaided' ? 'No assistance.' : 'Facilitator provided help.',
            'Measure is correct unaided completion.',
          ].join(' '),
        }
      : undefined

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    if (!task) {
      start({ observed: mode === 'observe', preview: form.get('variant') === 'B' })
      return
    }
    if (!response) {
      const debit = String(form.get('credits'))
      const correct = travel
        ? !unanswered && checks.every((item, i) => item[2] === chosen.includes(i))
        : debit === '2'
      answer({
        correct,
        answer: travel
          ? unanswered
            ? 'Unsure'
            : chosen.map((i) => checks[i][0]).join(', ')
          : debit === '?'
            ? 'Unsure'
            : debit + ' credits',
        date: new Date().toISOString(),
        id: crypto.randomUUID(),
      })
      return
    }
    if (!record || saved || form.get('confirm') !== 'yes') return
    fail('')
    act('note', { record, consent: true })
      .then((r) => {
        if (r.run?.errors.length) fail(r.run.errors[0])
        else finish(true)
      })
      .catch((err) => fail(err.message))
  }
  function reset() {
    start(undefined)
    answer(undefined)
    finish(false)
    fail('')
    changeMode('practice')
    setHelp('')
    choose([])
    setUnanswered(false)
  }
  const step = !task ? 'Set up' : saved ? 'Saved' : response ? 'Result' : preview ? 'Variant B' : 'Variant A'
  return (
    <Modal title={title} overline={'Simulation · ' + step} close={close} busy={busy}>
      <form onSubmit={submit} className="rehearsal-form">
        <fieldset className="stack" disabled={busy} key={step}>
          {!task ? (
            <>
              <p>
                Keep the workspace private and read the task aloud. Use each variant with different people to
                avoid giving away the answer.
              </p>
              <label className="field">
                Session
                <select data-first value={mode} onChange={(e) => changeMode(e.target.value)}>
                  <option value="practice">Practice only · nothing saved</option>
                  {data.user.role !== 'reviewer' && manual?.enabled && (
                    <option value="observe">Observe a consenting participant</option>
                  )}
                </select>
              </label>
              <label className="field">
                Variant
                <select name="variant">
                  <option value="A">A · {travel ? 'Plain checklist' : 'Current balance'}</option>
                  <option value="B">B · {travel ? 'Flag affected items' : 'Preview the cost'}</option>
                </select>
              </label>
              <p>
                {travel
                  ? 'Fictional reservations only. Do not request travel details.'
                  : 'Both variants use the same fictional balance and debit. No credits or real videos are involved.'}
              </p>
              {mode === 'observe' && (
                <label className="rehearsal-check">
                  <input type="checkbox" required />I have consent to observe an adult in the{' '}
                  {data.workspace.product.country} study and save one anonymous task outcome for internal
                  analysis.
                </label>
              )}
              <button className="btn primary" type="submit">
                {mode === 'practice' ? 'Start practice' : 'Start observation'} <ArrowRight size={15} />
              </button>
            </>
          ) : !response ? (
            <>
              <p className="rehearsal-mode">
                {observed ? 'Observed task' : 'Practice only'} · fictional data
              </p>
              {travel ? (
                <>
                  <p>
                    You move the group’s arrival from January 12 to January 11. The return date stays the
                    same. Select everything you need to review.
                  </p>
                  <div className="rehearsal-list">
                    {checks.map(([name, detail, affected], i) => (
                      <label key={name} className="rehearsal-check">
                        <input
                          type="checkbox"
                          checked={chosen.includes(i)}
                          onChange={(e) => {
                            setUnanswered(false)
                            choose(e.target.checked ? [...chosen, i] : chosen.filter((id) => id !== i))
                          }}
                        />
                        <span>
                          <b>{name}</b>
                          <small>{detail}</small>
                          {preview && affected && <strong>Review after date change</strong>}
                        </span>
                      </label>
                    ))}
                    <label className="rehearsal-check">
                      <input
                        type="checkbox"
                        checked={unanswered}
                        onChange={(e) => {
                          choose([])
                          setUnanswered(e.target.checked)
                        }}
                      />
                      Unsure
                    </label>
                  </div>
                </>
              ) : (
                <>
                  <p>
                    Correct the narration in scene 3. Change “365 days” to “366 days” for a leap year. Keep
                    all five other scenes as they are.
                  </p>
                  <div className="rehearsal-preview">
                    <b>12 test credits available</b>
                    {preview && (
                      <span>
                        Redo scene 3 only · 2 credits
                        <br />
                        10 credits will remain.
                      </span>
                    )}
                  </div>
                  <label className="field">
                    What will this correction cost?
                    <select name="credits" required defaultValue="">
                      <option value="" disabled>
                        Choose a prediction
                      </option>
                      {[0, 1, 2, 6, 12].map((n) => (
                        <option key={n} value={n}>
                          {n} {n === 1 ? 'credit' : 'credits'}
                        </option>
                      ))}
                      <option value="?">Unsure</option>
                    </select>
                  </label>
                </>
              )}
              <button
                type="submit"
                className="btn primary"
                disabled={travel && !chosen.length && !unanswered}
              >
                {travel ? 'Check selection' : 'Simulate correction'}
              </button>
            </>
          ) : saved ? (
            <>
              <p role="status">One anonymous simulation outcome was saved to Evidence.</p>
            </>
          ) : (
            <>
              <h3 role="status">
                {response.correct ? 'Correct response' : 'Answer differed'} · {variant}
              </h3>
              <p>Response — {response.answer}</p>
              <div className="rehearsal-preview">
                {travel
                  ? 'Review the hotel, insurance and application draft. The January 20 return flight is unchanged.'
                  : 'Scene 3 now says “366 days”. Only this scene changed. The simulated debit was 2 credits and 10 remain.'}
              </div>
              {!observed ? (
                <p>Practice only. This response cannot enter the evidence library.</p>
              ) : (
                <>
                  <label className="field">
                    Facilitator assistance
                    <select value={assistance} onChange={(e) => setHelp(e.target.value)} required>
                      <option value="" disabled>
                        Choose one
                      </option>
                      <option value="unaided">None</option>
                      <option value="assisted">Help was provided</option>
                    </select>
                  </label>
                  {record && (
                    <>
                      <p>
                        {record.text} <b>{record.numerator} of 1</b>
                      </p>
                      <label className="rehearsal-check">
                        <input type="checkbox" name="confirm" value="yes" key={assistance} required />I
                        observed this response from an actual participant and have permission to retain this
                        result for {manual?.retentionDays} days.
                      </label>
                      <ErrorText message={savingError} />
                      <button type="submit" className="btn primary">
                        <Check size={15} />
                        {busy ? 'Saving…' : 'Save observed result'}
                      </button>
                    </>
                  )}
                </>
              )}
            </>
          )}
          <div className="form-actions">
            {task && (
              <button type="button" className="btn" onClick={reset}>
                <RotateCcw size={14} />
                Start over
              </button>
            )}
            <button type="button" className="btn" onClick={close}>
              {saved || !observed ? 'Close' : 'Discard'}
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  )
}
