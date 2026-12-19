'use client'
import { useState, type FormEvent } from 'react'
import { CountryField } from './CountryField'
import { ResearchProgress } from './ResearchProgress'
import { ErrorText, Modal } from './ui'

export type CreateAction = 'create' | 'discoverCreate'

/**
 * New workspace dialog. The shell owns the request: `submit` resolves after the
 * action finishes and closes this dialog on success. On failure the dialog stays
 * mounted, so drafts survive and `error` explains what to fix.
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
  const [website, setWebsite] = useState('')
  const [country, setCountry] = useState<string>()
  const researching = pending === 'discoverCreate'
  const create = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const url = String(form.get('website') ?? '').trim()
    submit(url ? 'discoverCreate' : 'create', {
      ...(url ? { url } : {}),
      name: form.get('name'),
      country: String(form.get('country')).trim().toUpperCase(),
      question: form.get('question'),
    })
  }
  return (
    <Modal title="New workspace" close={close} busy={busy}>
      <form onSubmit={create}>
        <fieldset
          disabled={busy}
          hidden={researching}
          style={researching ? { display: 'none' } : undefined}
          className="stack"
          onChange={(event) => {
            const input = event.target
            if (input instanceof HTMLInputElement && input.name === 'country') setCountry(input.value)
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
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
            />
          </label>
          <label className="field">
            Product name
            <input
              required={!website.trim()}
              name="name"
              maxLength={70}
              placeholder={website.trim() ? 'Optional — discovered from your website' : undefined}
            />
          </label>
          <CountryField
            key={website.trim() ? 'website' : 'manual'}
            required={!website.trim()}
            defaultValue={country ?? (website.trim() ? '' : 'US')}
          />
          <label className="field">
            Decision question
            <textarea
              required={!website.trim()}
              name="question"
              maxLength={300}
              rows={3}
              placeholder={
                website.trim()
                  ? 'Optional — what do you want to learn?'
                  : 'Which problem should we solve next?'
              }
            />
          </label>
          <ErrorText message={error} />
          <div className="form-actions">
            <button type="button" className="btn" onClick={close}>
              Cancel
            </button>
            <button className="btn primary">Create workspace</button>
          </div>
        </fieldset>
        {researching && <ResearchProgress url={website} />}
      </form>
    </Modal>
  )
}
