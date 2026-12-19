'use client'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { ArrowLeft, ChevronDown, Globe2, IdCard, LoaderCircle, Radio, Users2 } from 'lucide-react'
import { CountryField } from './CountryField'
import { ResearchProgress } from './ResearchProgress'
import { ErrorText, Modal } from './ui'
import styles from './CreateWorkspace.module.css'

export type CreateAction = 'create' | 'discoverCreate'
type Mode = 'website' | 'manual'

/**
 * New workspace dialog. Website research is the default; manual setup creates a
 * customer-research workspace without a website. The shell owns the request: `submit`
 * resolves after the action finishes and closes this dialog on success. On failure the
 * dialog stays mounted, so drafts, mode and disclosure survive and `error` explains what
 * to fix.
 */
export function CreateWorkspace({
  busy,
  pending,
  error,
  close,
  submit,
}: {
  busy: boolean
  /** Name of the action in flight, e.g. 'discoverCreate' while website research runs. */
  pending: string
  error: string
  close: () => void
  submit: (action: CreateAction, payload: Record<string, unknown>) => void
}) {
  const id = useId()
  const [mode, setMode] = useState<Mode>('website')
  const [details, setDetails] = useState(false)
  const [website, setWebsite] = useState('')
  const [country, setCountry] = useState('')
  const form = useRef<HTMLFormElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const websiteInput = useRef<HTMLInputElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  const questionInput = useRef<HTMLTextAreaElement>(null)
  const manual = mode === 'manual'
  const researching = pending === 'discoverCreate'

  // Native validation cannot focus a field inside the collapsed details, so reveal it first.
  useEffect(() => {
    const element = form.current!
    const reveal = (event: Event) => {
      if (panel.current?.hidden && panel.current.contains(event.target as Node))
        flushSync(() => setDetails(true))
    }
    element.addEventListener('invalid', reveal, true)
    return () => element.removeEventListener('invalid', reveal, true)
  }, [])
  // After a failed request the form returns; put focus where a retry starts.
  useEffect(() => {
    if (error) (mode === 'manual' ? nameInput : websiteInput).current?.focus()
  }, [error, mode])

  const switchMode = (next: Mode) => {
    const drafted = !!country.trim() || !!questionInput.current?.value.trim()
    flushSync(() => {
      setMode(next)
      // Details typed during manual setup stay visible when switching back.
      if (next === 'website' && drafted) setDetails(true)
    })
    const target = next === 'manual' ? nameInput.current : websiteInput.current
    target?.focus()
  }
  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const values = new FormData(event.currentTarget)
    const text = (key: string) => String(values.get(key) ?? '')
    const research = { country: text('country').trim().toUpperCase(), question: text('question') }
    // Website research names the product from the site; the server uses the hostname until then.
    if (manual) submit('create', { name: text('name'), ...research })
    else submit('discoverCreate', { url: text('website').trim(), name: '', ...research })
  }
  return (
    <Modal title="New workspace" close={close} busy={busy}>
      <form ref={form} onSubmit={create}>
        <fieldset className={styles.fields} disabled={busy} hidden={researching}>
          {manual && (
            <p className={styles.lead}>
              Start customer research without a website. You can add one later from Overview.
            </p>
          )}
          <div className={styles.website} hidden={manual}>
            <label className={styles.label} htmlFor={id + 'website'}>
              Website
            </label>
            <span className={styles.control}>
              <Globe2 size={17} aria-hidden />
              <input
                id={id + 'website'}
                ref={websiteInput}
                name="website"
                inputMode="url"
                enterKeyHint="go"
                autoComplete="url"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={2048}
                placeholder="your-product.com"
                required={!manual}
                aria-describedby={id + 'website-hint'}
                data-first
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
              />
            </span>
            <p id={id + 'website-hint'} className={styles.hint}>
              We’ll identify your product, find competitors and start monitoring their websites.
            </p>
            <ul className={styles.includes} aria-label="What you get">
              <li>
                <IdCard size={14} aria-hidden /> Product profile
              </li>
              <li>
                <Users2 size={14} aria-hidden /> Competitors
              </li>
              <li>
                <Radio size={14} aria-hidden /> Daily website checks
              </li>
            </ul>
          </div>
          <div className={styles.extra} data-mode={mode}>
            {!manual && (
              <button
                type="button"
                className={styles.disclosure}
                aria-expanded={details}
                aria-controls={id + 'details'}
                onClick={() => setDetails(!details)}
              >
                <span>
                  Add customer research details <span className={styles.optional}>(optional)</span>
                </span>
                <ChevronDown size={16} aria-hidden />
              </button>
            )}
            <div
              id={id + 'details'}
              ref={panel}
              className={styles.details}
              hidden={!manual && !details}
              onChange={(event) => {
                const input = event.target
                if (input instanceof HTMLInputElement && input.name === 'country') setCountry(input.value)
              }}
            >
              {/* Website research names the product itself. The field stays mounted so a
                  manual draft survives a round trip through website mode. */}
              <label className="field" hidden={!manual}>
                Product name
                <input ref={nameInput} name="name" required={manual} maxLength={70} />
              </label>
              {/* Manual setup suggests a market; website research never assumes one. */}
              <CountryField key={mode} required={manual} defaultValue={manual ? country || 'US' : country} />
              <label className="field">
                Decision question
                <textarea
                  ref={questionInput}
                  name="question"
                  required={manual}
                  maxLength={300}
                  rows={3}
                  placeholder={
                    manual
                      ? 'Which problem should we solve next?'
                      : 'What do you want to learn from customers?'
                  }
                />
              </label>
            </div>
          </div>
          <ErrorText message={error} />
          <div className={styles.actions}>
            {manual ? (
              <button type="button" className={styles.switch} onClick={() => switchMode('website')}>
                <ArrowLeft size={14} aria-hidden />
                Use a website instead
              </button>
            ) : (
              <p className={styles.alternative}>
                No website?{' '}
                <button type="button" className={styles.switch} onClick={() => switchMode('manual')}>
                  Set up manually
                </button>
              </p>
            )}
            <div className={styles.buttons}>
              <button type="button" className="btn" onClick={close}>
                Cancel
              </button>
              <button className="btn primary">
                {pending === 'create' && <LoaderCircle size={15} className="spin" aria-hidden />}
                Create workspace
              </button>
            </div>
          </div>
        </fieldset>
        {researching && <ResearchProgress url={website} />}
      </form>
    </Modal>
  )
}
