import { Fragment, useRef, useState, useMemo, useEffect, type FormEvent } from 'react'
import {
  ArrowUpRight,
  ChevronRight,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Upload,
  Search,
  FilePlus2,
  FileText,
  History,
  Languages,
  Trash2,
  Pencil,
  ListFilter,
  Star,
  RefreshCw,
  Download,
  OctagonAlert,
  X,
} from 'lucide-react'
import type { Snapshot, Evidence, Kind, RecordInput, Act, Run, Decision } from '../lib/types'
import { contextOnly, manualThemes } from '../lib/classification'
import { evidenceImpact } from '../lib/decisions'
import { CountryField } from './CountryField'
import './evidence.css'
import { type Index, kindIcons, shortDate } from './analysisView'
import {
  Chip,
  Empty,
  Modal,
  ErrorText,
  formatDate,
  formatCount,
  TopicCredit,
  iso,
  kindNames,
  toneLabels,
  sentiments,
  WebLink,
} from './ui'

export type EvidenceProps = { data: Snapshot; index: Index; busy: boolean; act: Act }
export type Filter = { product?: string; kind?: Kind; tone?: string; source?: string; search?: string }
export type Editor = { mode: 'new' } | { mode: 'edit' | 'delete' | 'classify'; entry: Evidence }

function toneChip(index: Index, id: string, theme?: string) {
  const tone = index.tone(id, theme)
  return tone ? <Chip tone={tone} label={toneLabels[tone]} /> : <Chip label="Unclassified" />
}

export function EvidenceDetails({
  index,
  data,
  entry,
  openEditor,
}: {
  index: Index
  data: Snapshot
  entry: Evidence
  openEditor?: (editor: Editor) => void
}) {
  const w = data.workspace,
    source = w.sources.find((s) => s.id === entry.sourceId)
  const canWrite = data.user.role !== 'reviewer' && openEditor
  const tone = index.tone(entry.id)
  const flagged = tone === 'review'
  const observations = flagged ? [] : (index.observations.get(entry.id) ?? [])
  const Icon = kindIcons[entry.kind]
  return (
    <article className="record-detail">
      <header className="record-detail-head">
        <span className="record-icon">
          <Icon size={17} />
        </span>
        <div>
          <div className="record-detail-title">
            <b>{entry.product}</b>
            {toneChip(index, entry.id)}
            {!!entry.rating && (
              <span className="rating">
                <Star size={13} fill="currentColor" /> {entry.rating}/5
              </span>
            )}
          </div>
          <div className="details-meta">
            {[
              source?.name,
              kindNames[entry.kind],
              entry.country,
              entry.language,
              entry.version && 'v' + entry.version,
              formatDate(entry.date),
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>
      </header>
      <blockquote>{entry.text}</blockquote>
      {entry.kind === 'event' && entry.denominator != null && entry.numerator != null && (
        <div className="record-count">
          <b>
            {entry.numerator} of {entry.denominator}
          </b>{' '}
          observed · {((100 * entry.numerator) / entry.denominator).toFixed(1)}%
        </div>
      )}
      {source?.provider === 'gnome' ? (
        <TopicCredit url={entry.url} />
      ) : (
        <WebLink url={entry.url}>
          View source <ArrowUpRight size={14} />
        </WebLink>
      )}
      {flagged && (
        <div className="review-notice">
          <p>
            {manualThemes(entry).length === 1
              ? 'This text contains instructions. It can only be kept as context.'
              : entry.language && !/^en(?:$|[-_])/i.test(entry.language)
                ? 'Automatic analysis covers English only. This record needs a manual review.'
                : 'No topic matched this record. It needs a manual review.'}
          </p>
          {!canWrite && <p>An owner or analyst can classify this record.</p>}
          {canWrite && (
            <button className="btn small primary" onClick={() => openEditor({ mode: 'classify', entry })}>
              Classify record
            </button>
          )}
        </div>
      )}
      {!!observations.length && (
        <section className="record-topics-detail">
          <h3>Topics</h3>
          {observations.map((o, i) => (
            <div className="record-observation" key={i}>
              <div className="record-observation-head">
                <b>{o.theme}</b>
                <Chip label={toneLabels[o.sentiment]} tone={o.sentiment} />
              </div>
              <dl className="pairs">
                {(
                  [
                    ['Goal', o.goal],
                    ['Barrier', o.barrier],
                    ['Benefit', o.benefit],
                    ['Workaround', o.workaround],
                    [entry.kind === 'event' ? 'Observed action' : 'Reported action', o.action],
                  ] as const
                ).map(
                  ([k, v]) =>
                    v && (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ),
                )}
              </dl>
            </div>
          ))}
        </section>
      )}
      {entry.classification && (
        <div className="record-classified">
          <span className="details-meta">
            Classified by {entry.classification.by} · {formatDate(entry.classification.at, true, true)}
          </span>
          {canWrite && !flagged && !!tone && (
            <button className="btn small" onClick={() => openEditor({ mode: 'classify', entry })}>
              Edit classification
            </button>
          )}
        </div>
      )}
      <footer className="record-detail-foot">
        <span className="details-meta">
          Revision {entry.revision} · Imported {formatDate(entry.importedAt)} · Expires{' '}
          {formatDate(entry.expiresAt)}
        </span>
        {!!canWrite && (
          <div className="row">
            {source?.provider === 'manual' && (
              <button className="btn small" onClick={() => openEditor({ mode: 'edit', entry })}>
                <Pencil size={14} /> Edit
              </button>
            )}
            <button className="btn small danger" onClick={() => openEditor({ mode: 'delete', entry })}>
              <Trash2 size={14} /> Delete
            </button>
          </div>
        )}
      </footer>
    </article>
  )
}

const pageSize = 30

export function EvidenceList({
  entries,
  index,
  view,
  theme,
}: {
  theme?: string
  entries: Evidence[]
  index: Index
  view: (entry: Evidence) => void
}) {
  const [visible, setVisible] = useState(pageSize)
  return (
    <div className="records">
      {entries.slice(0, visible).map((e) => {
        const topics = [
          ...new Set(
            index.observations
              .get(e.id)
              ?.filter((o) => o.sentiment !== 'review')
              .map((o) => o.theme),
          ),
        ]
        const Icon = kindIcons[e.kind]
        return (
          <button className="record" key={e.id} onClick={() => view(e)}>
            <span className="record-icon">
              <Icon size={16} />
            </span>
            <span className="record-main">
              <span className="record-header">
                <b>{e.product}</b>
                <span className="record-kind">
                  {kindNames[e.kind]}
                  {e.country ? ' · ' + e.country : ''}
                </span>
                {toneChip(index, e.id, theme)}
                <span className="record-date">{shortDate(e.date)}</span>
              </span>
              <span className="record-text">{e.text}</span>
              {!!topics.length && (
                <span className="record-topics">
                  {topics.map((t, i) => (
                    <Fragment key={t}>
                      {i > 0 && ' '}
                      <span>{t}</span>
                    </Fragment>
                  ))}
                </span>
              )}
            </span>
            <ChevronRight size={16} />
          </button>
        )
      })}
      {entries.length > visible && (
        <button className="btn more" onClick={() => setVisible((n) => n + pageSize)}>
          Show {Math.min(pageSize, entries.length - visible)} more <ChevronDown size={15} />
        </button>
      )}
    </div>
  )
}

export function EvidenceSaveNotice({
  data,
  index,
  savedId,
  entries,
  view,
  openDecision,
}: {
  data: Snapshot
  index: Index
  savedId?: string
  entries?: Evidence[]
  view?: (entry: Evidence) => void
  openDecision?: (decision: Decision) => void
}) {
  const saved = savedId ? index.rows.get(savedId) : undefined
  if (!saved) return null
  const outside = entries && view && !entries.slice(0, pageSize).includes(saved)
  const impacted = data.workspace.decisions.filter((d) =>
    d.evidenceChanges?.some((c) => c.evidenceId === saved.id && c.revision === saved.revision),
  )
  if (!outside && (!openDecision || !impacted.length)) return null
  return (
    <div className="evidence-notice" aria-live="polite">
      {outside && (
        <div className="evidence-notice-row">
          <CircleCheck size={16} />
          <span>
            <b>Saved outside this view</b> The current filters hide this record.
          </span>
          <button className="text-action" onClick={() => view(saved)}>
            View record
          </button>
        </div>
      )}
      {openDecision && !!impacted.length && (
        <div className="evidence-notice-row">
          <History size={16} />
          <span>
            <b>{formatCount(impacted.length, 'decision')} to recheck</b> They cite this record.
          </span>
          <span className="evidence-notice-links">
            {impacted.map((d) => (
              <button key={d.id} className="text-action" onClick={() => openDecision(d)}>
                Review decision · {d.title} <ArrowUpRight size={14} />
              </button>
            ))}
          </span>
        </div>
      )}
    </div>
  )
}

export function Inbox({
  data,
  index,
  filter,
  setFilter,
  view,
  add,
  savedId,
  openDecision,
}: {
  data: Snapshot
  index: Index
  filter: Filter
  setFilter: (f: Filter) => void
  view: (entry: Evidence) => void
  add: () => void
  savedId?: string
  openDecision?: (decision: Decision) => void
}) {
  const w = data.workspace
  // A removed option must not keep filtering the list when the select shows “All”.
  useEffect(() => {
    if (!w.evidence.length && Object.values(filter).some(Boolean)) setFilter({})
    else if (filter.product && !w.evidence.some((e) => e.product === filter.product))
      setFilter({ ...filter, product: undefined })
  }, [filter, setFilter, w.evidence])
  const entries = useMemo(() => {
    const q = filter.search?.trim().toLowerCase()
    return w.evidence
      .filter(
        (e) =>
          (!filter.product || filter.product === e.product) &&
          (!filter.kind || filter.kind === e.kind) &&
          (!filter.source || filter.source === e.sourceId) &&
          (!filter.tone || filter.tone === (index.tone(e.id) ?? 'unclassified')) &&
          (!q ||
            [
              e.product,
              e.text,
              e.country,
              e.language,
              e.version,
              index.tone(e.id) === 'review' ? 'Needs review Manual review' : '',
              ...(index.observations.get(e.id) ?? []).map((o) => o.theme),
            ]
              .join(' ')
              .toLowerCase()
              .includes(q)),
      )
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
  }, [filter, w.evidence, index])
  const options = [
    [
      'product',
      'All products',
      Array.from(new Set(w.evidence.map((e) => e.product)))
        .sort()
        .map((p) => [p, p]),
    ],
    ['kind', 'All types', Object.entries(kindNames)],
    [
      'tone',
      'All sentiment',
      [
        ['review', toneLabels.review],
        ...sentiments.map((s) => [s, toneLabels[s]]),
        ['unclassified', 'Unclassified'],
      ],
    ],
    ['source', 'All sources', w.sources.map((s) => [s.id, s.name])],
  ] as const
  const filtered = Object.values(filter).some(Boolean)
  if (!w.evidence.length)
    return (
      <section className="panel">
        <Empty
          title="No customer feedback yet"
          body={
            data.user.role === 'reviewer'
              ? 'Your team can add authorized notes or connect a source.'
              : 'Start with a research note, an interview, or a CSV of approved feedback.'
          }
          icon={<FileText />}
        >
          {data.user.role !== 'reviewer' && (
            <button className="btn primary" onClick={add}>
              <FilePlus2 size={16} /> Add evidence
            </button>
          )}
          {w.discovery && <span className="evidence-separate">Website observations stay in Overview.</span>}
        </Empty>
      </section>
    )
  return (
    <section className="panel inbox">
      <div className="filters">
        <label className="search">
          <Search size={16} />
          <input
            type="search"
            aria-label="Search evidence"
            placeholder="Search text, topics, products…"
            value={filter.search ?? ''}
            onChange={(e) => setFilter({ ...filter, search: e.currentTarget.value })}
          />
        </label>
        {options.map(([name, title, opts]) => (
          <select
            key={name}
            aria-label={title}
            data-active={filter[name] ? true : undefined}
            value={filter[name] ?? ''}
            onChange={(e) => setFilter({ ...filter, [name]: e.currentTarget.value })}
          >
            <option value="">{title}</option>
            {opts.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        ))}
      </div>
      <EvidenceSaveNotice
        data={data}
        index={index}
        savedId={savedId}
        entries={entries}
        view={view}
        openDecision={openDecision}
      />
      <div className="list-summary">
        <span aria-live="polite">
          {filtered
            ? entries.length.toLocaleString('en-US') + ' of ' + formatCount(w.evidence.length, 'record')
            : formatCount(entries.length, 'record')}{' '}
          · Newest first
        </span>
        {filtered && (
          <button className="text-action" onClick={() => setFilter({})}>
            <X size={13} /> Reset filters
          </button>
        )}
      </div>
      {entries.length ? (
        <EvidenceList key={JSON.stringify(filter) + w.revision} entries={entries} index={index} view={view} />
      ) : (
        <Empty
          icon={<ListFilter />}
          title="No matching records"
          body="Try another search, or reset the filters above."
        />
      )}
    </section>
  )
}

function ClassificationFields({ entry }: { entry: Evidence }) {
  return (
    <>
      <blockquote>{entry.text}</blockquote>
      <label className="field">
        Topic
        <select name="theme" data-first required defaultValue={entry.classification?.theme ?? ''}>
          <option value="" disabled>
            Choose a topic
          </option>
          {manualThemes(entry).map((name) => (
            <option value={name} key={name}>
              {name === contextOnly ? 'No matching topic · keep as context' : name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Sentiment
        <select name="sentiment" required defaultValue={entry.classification?.sentiment ?? ''}>
          <option value="" disabled>
            Choose sentiment
          </option>
          {sentiments.map((tone) => (
            <option value={tone} key={tone}>
              {toneLabels[tone]}
            </option>
          ))}
        </select>
      </label>
      <p className="muted footnote">
        This saves your classification and updates the brief. Records kept as context stay out of findings.
      </p>
    </>
  )
}

function EditImpact({
  data,
  original,
  classifying,
  impact,
}: {
  data: Snapshot
  original: Evidence
  classifying: boolean
  impact?: ReturnType<typeof evidenceImpact>
}) {
  const w = data.workspace
  const clearsClassification =
    original.classification && !classifying && (impact?.invalidates || impact?.fields.includes('Language'))
  const affected = w.decisions.filter((d) => d.evidenceIds.includes(original.id))
  if (!affected.length && !w.approved && !clearsClassification) return null
  return (
    <div className={'review-notice' + (impact?.invalidates ? ' invalidates' : '')} aria-live="polite">
      {affected.length > 0 && (
        <>
          <b>{formatCount(affected.length, 'decision')} citing this record</b>
          {affected.map((d) => (
            <details key={d.id} className="extra">
              <summary>
                {d.title} · {formatDate(d.createdAt)}
              </summary>
              <p>
                {d.owner || d.reviewer} · {d.action}
              </p>
              {d.notes && <p>{d.notes}</p>}
            </details>
          ))}
          {impact?.fields.length ? <p>Changed · {impact.fields.join(', ')}</p> : null}
          {impact?.invalidates ? (
            <strong>
              Saving invalidates these decisions and removes their details, including reasons and outcomes.
            </strong>
          ) : (
            <p>
              {classifying
                ? 'Changing this classification preserves decision history and flags it for review.'
                : 'Changing the version or other details preserves decision history and flags it for review.'}
            </p>
          )}
        </>
      )}
      {clearsClassification && <p>Saving clears the manual classification.</p>}
      {w.approved && <p>Saving changes returns the approved brief to draft.</p>}
    </div>
  )
}

function readRecord(form: FormData, original?: Evidence): RecordInput {
  const get = (key: string) => String(form.get(key) ?? '').trim()
  const date = get('date')
  const kind = get('kind') as Kind
  return {
    product: get('product'),
    kind,
    date: original?.date.slice(0, 10) === date ? original.date : date,
    text: get('text'),
    country: get('country').toUpperCase() || undefined,
    language: get('language') || undefined,
    version: get('version') || undefined,
    url: get('url') || undefined,
    externalId: original?.externalId,
    ...(kind === 'event'
      ? { numerator: Number(get('numerator')), denominator: Number(get('denominator')) }
      : { rating: get('rating') ? Number(get('rating')) : undefined }),
  }
}

export function EvidenceEditor({
  editor,
  data,
  busy,
  act,
  close,
  saved,
}: { editor: Editor; close: () => void; saved?: (id: string) => void } & EvidenceProps) {
  const w = data.workspace
  const original = editor.mode === 'new' ? undefined : editor.entry
  const [method, setMethod] = useState<'note' | 'csv'>('note')
  const [kind, setKind] = useState<Kind>(original?.kind ?? 'interview')
  const [impact, setImpact] = useState<ReturnType<typeof evidenceImpact>>()
  const [draft, setDraft] = useState<Record<string, string>>({})
  // Snapshot the uncontrolled controls before switching modes unmounts them.
  function rememberDraft(form: HTMLFormElement) {
    const values = { ...draft }
    for (const [key, value] of new FormData(form)) {
      if (typeof value !== 'string' || (kind === 'event' && key === 'product')) continue
      values[key] = value
    }
    setDraft(values)
  }
  const [csv, setCsv] = useState('')
  const [file, setFile] = useState('')
  const [fileError, setFileError] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState<Run>()
  const [reading, setReading] = useState(false)
  const [auth, setAuth] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const products =
    kind === 'event'
      ? [w.product.name]
      : Array.from(
          new Set([
            w.product.name,
            ...w.product.competitors.map((c) => c.name),
            ...(original ? [original.product] : []),
          ]),
        )
  const canSubmit = (w.demo || auth) && !(method === 'csv' && fileError)
  const adding = editor.mode === 'new'
  const removing = editor.mode === 'delete'
  const classifying = editor.mode === 'classify'
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setError('')
    try {
      if (removing) {
        await act('delete', { id: original?.id })
        close()
        return
      }
      if (classifying) {
        const { savedId } = await act('classify', {
          id: original?.id,
          theme: form.get('theme'),
          sentiment: form.get('sentiment'),
        })
        if (savedId) saved?.(savedId)
        close()
        return
      }
      if (!canSubmit) throw Error('Confirm permission before adding evidence.')
      if (method === 'csv') {
        const { run } = await act('csv', { csv, consent: true })
        if (run) setResult(run)
        else close()
        return
      }
      const record = readRecord(form, original)
      if (kind === 'event' && Number(record.numerator) > Number(record.denominator))
        throw Error('The event count cannot exceed the total.')
      const { savedId } = await act(adding ? 'note' : 'edit', { id: original?.id, record, consent: true })
      if (savedId) saved?.(savedId)
      close()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <Modal
      title={
        result
          ? 'Import report'
          : adding
            ? 'Add evidence'
            : removing
              ? 'Delete evidence?'
              : classifying
                ? 'Classify record'
                : 'Edit evidence'
      }
      overline={w.demo ? 'Sample workspace' : w.product.name}
      close={close}
      busy={busy}
    >
      {result ? (
        <div className="stack">
          <div className="evidence-import-status" data-status={result.status}>
            {result.status === 'success' ? (
              <CircleCheck size={18} />
            ) : result.status === 'partial' ? (
              <CircleAlert size={18} />
            ) : (
              <OctagonAlert size={18} />
            )}
            <div>
              <b>
                {result.status === 'success'
                  ? 'Import complete'
                  : result.status === 'partial'
                    ? 'Some records were skipped'
                    : 'Import failed'}
              </b>
              <p>
                {result.accepted} accepted · {result.updated} updated · {result.duplicates} duplicates ·{' '}
                <strong>{w.evidence.length} total</strong> in workspace
              </p>
            </div>
          </div>
          {result.market && (
            <div className="evidence-import-market">
              <p>
                Saved records · {result.market.matched} in {result.market.country} · {result.market.other} in
                other markets · {result.market.unknown} without a country
              </p>
              {result.market.other + result.market.unknown > 0 && (
                <p>
                  Only {result.market.country} records can support a test. The others stay visible as context.
                  {result.market.unknown > 0 && ' Edit a record in Evidence if you can verify its country.'}
                </p>
              )}
            </div>
          )}
          {!!result.errors.length && (
            <ul className="error-text evidence-import-errors">
              {result.errors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          )}
          <div className="form-actions">
            {result.errors.length > 0 && (
              <button className="btn" onClick={() => setResult(undefined)}>
                Correct CSV
              </button>
            )}
            <button className="btn primary" onClick={close}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={submit}
          onChange={(e) => {
            if (original && editor.mode === 'edit') {
              setImpact(evidenceImpact(original, readRecord(new FormData(e.currentTarget), original)))
            }
          }}
        >
          <fieldset disabled={busy || reading} className="stack">
            {removing ? (
              <>
                <p>
                  Remove this record and the analysis based on it? Related decisions may be invalidated. This
                  action cannot be undone.
                </p>
                <blockquote>{original?.text}</blockquote>
              </>
            ) : classifying && original ? (
              <ClassificationFields entry={original} />
            ) : (
              <>
                {adding && (
                  <div className="segmented">
                    <button
                      type="button"
                      aria-pressed={method === 'note'}
                      onClick={() => {
                        if (method === 'note') return
                        setAuth(false)
                        setMethod('note')
                        setError('')
                      }}
                    >
                      <Pencil size={14} /> Single record
                    </button>
                    <button
                      type="button"
                      aria-pressed={method === 'csv'}
                      onClick={(e) => {
                        if (method === 'csv') return
                        rememberDraft(e.currentTarget.form!)
                        setAuth(false)
                        setMethod('csv')
                        setError('')
                      }}
                    >
                      <Upload size={14} /> Import CSV
                    </button>
                  </div>
                )}
                <p className="evidence-note">
                  <Languages size={15} />
                  <span>
                    Automatic analysis covers English only.{' '}
                    {method === 'csv' ? 'Set the language column' : 'Enter a language code below'} (e.g. es
                    for Spanish) to flag other languages for manual review.
                  </span>
                </p>
                {method === 'note' ? (
                  <>
                    <div className="form-grid">
                      <label className="field">
                        Product
                        <select
                          required
                          name="product"
                          key={kind === 'event' ? 'owned' : 'all'}
                          defaultValue={
                            kind === 'event'
                              ? w.product.name
                              : (draft.product ?? original?.product ?? w.product.name)
                          }
                        >
                          {products.map((p) => (
                            <option key={p}>{p}</option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        Type
                        <select
                          name="kind"
                          value={kind}
                          onChange={(e) => {
                            rememberDraft(e.currentTarget.form!)
                            setKind(e.currentTarget.value as Kind)
                            setError('')
                          }}
                        >
                          {Object.entries(kindNames).map(([v, label]) => (
                            <option key={v} value={v}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label className="field">
                      Evidence text
                      <textarea
                        name="text"
                        data-first
                        rows={4}
                        defaultValue={draft.text ?? original?.text}
                        required
                        maxLength={4000}
                        placeholder={
                          kind === 'event'
                            ? 'Describe what you observed and how it was measured.'
                            : 'Add the original wording without personal details.'
                        }
                      />
                    </label>
                    {kind === 'event' && (
                      <div className="form-grid">
                        <label className="field">
                          Observed count
                          <input
                            required
                            type="number"
                            min={0}
                            name="numerator"
                            defaultValue={draft.numerator ?? original?.numerator}
                          />
                        </label>
                        <label className="field">
                          Total eligible
                          <input
                            required
                            type="number"
                            min={1}
                            name="denominator"
                            defaultValue={draft.denominator ?? original?.denominator}
                          />
                        </label>
                      </div>
                    )}
                    <div className="form-grid">
                      <label className="field">
                        Date (UTC)
                        <input
                          required
                          name="date"
                          type="date"
                          max={iso()}
                          defaultValue={draft.date ?? original?.date.slice(0, 10) ?? iso()}
                        />
                      </label>
                      <CountryField
                        required={false}
                        defaultValue={draft.country ?? (original ? original.country : w.product.country)}
                      />
                    </div>
                    <details className="extra">
                      <summary>Source details</summary>
                      <div className="form-grid">
                        <label className="field">
                          Language
                          <input
                            name="language"
                            defaultValue={draft.language ?? original?.language}
                            placeholder="en"
                          />
                        </label>
                        <label className="field">
                          Version
                          <input name="version" defaultValue={draft.version ?? original?.version} />
                        </label>
                        {kind !== 'event' && (
                          <label className="field">
                            Rating
                            <select name="rating" defaultValue={draft.rating ?? original?.rating ?? ''}>
                              <option value="">No rating</option>
                              {[1, 2, 3, 4, 5].map((n) => (
                                <option key={n} value={n}>
                                  {n} / 5
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                        <label className="field">
                          Source URL
                          <input
                            name="url"
                            type="url"
                            pattern="https://.+"
                            defaultValue={draft.url ?? original?.url}
                            placeholder="https://…"
                          />
                        </label>
                      </div>
                    </details>
                  </>
                ) : (
                  <>
                    <div className="evidence-upload">
                      <p>
                        Include text, product, kind and date. Use <strong>{w.product.name}</strong> or a
                        competitor. Add country when known. Only <strong>{w.product.country}</strong> records
                        can support a test. Use a unique externalId to update a record later.
                      </p>
                      <div className="row">
                        <button className="btn" type="button" onClick={() => fileInput.current?.click()}>
                          <Upload size={15} /> Choose CSV file
                        </button>
                        <a
                          className="btn"
                          href={
                            'data:text/csv;charset=utf-8,' +
                            encodeURIComponent(
                              'text,product,kind,date,externalId,country,language,version,rating,url,numerator,denominator\n',
                            )
                          }
                          download="siftwake-evidence.csv"
                        >
                          <Download size={15} /> Template
                        </a>
                      </div>
                    </div>
                    <details className="extra">
                      <summary>Example CSV row and accepted values</summary>
                      <p>Example for the template, with a five-star review from your focus market</p>
                      <code className="csv-example">
                        {[
                          '"Quick, easy export"',
                          '"' + w.product.name.replaceAll('"', '""') + '"',
                          'review',
                          iso(),
                          'sample-1',
                          w.product.country,
                          'en',
                          '1.0',
                          '5',
                          '',
                          '',
                          '',
                        ].join(',')}
                      </code>
                      <p>Product names · {products.join(' · ')}</p>
                      <p>
                        Use YYYY-MM-DD for dates, a two-letter country code and a rating from 1 to 5. Leave
                        unknown optional fields blank.
                      </p>
                    </details>
                    <input
                      hidden
                      type="file"
                      ref={fileInput}
                      accept=".csv,text/csv"
                      onChange={async (e) => {
                        const f = e.currentTarget.files?.[0]
                        e.currentTarget.value = ''
                        if (!f) return
                        setReading(true)
                        setAuth(false)
                        setFileError('')
                        setError('')
                        try {
                          if (f.size > 3000000) throw Error('Choose a CSV smaller than 3 MB.')
                          const text = await f.text()
                          setCsv(text)
                          setFile(f.name)
                        } catch (e) {
                          setFileError(
                            (e as Error).message +
                              (csv
                                ? ' Previous CSV kept. Choose another file or edit the text to continue.'
                                : ''),
                          )
                        } finally {
                          setReading(false)
                        }
                      }}
                    />
                    <label className="field">
                      {file || 'Paste CSV'}
                      <textarea
                        rows={6}
                        className="mono"
                        required
                        value={csv}
                        onChange={(e) => {
                          setCsv(e.target.value)
                          setFileError('')
                          setError('')
                          setAuth(false)
                          setFile('')
                        }}
                        placeholder="text,product,kind,date"
                      />
                    </label>
                    <span className="muted footnote">
                      Kinds include {Object.keys(kindNames).join(', ')}. Dates use YYYY-MM-DD. Events require
                      numerator, denominator and your own product name.
                    </span>
                  </>
                )}
                {w.demo ? (
                  <p className="footnote muted">
                    Use fictional records only. All evidence in this workspace is labeled as sample data.
                  </p>
                ) : (
                  <label className="consent evidence-consent">
                    <input
                      required
                      type="checkbox"
                      checked={auth}
                      onChange={(e) => setAuth(e.currentTarget.checked)}
                    />
                    <span>
                      I can store and analyze this content under the source policy
                      {data.user.role === 'owner' && (
                        <> “{w.sources.find((s) => s.provider === 'manual')?.policy}”</>
                      )}
                      . It contains no sensitive details or unlicensed material.
                    </span>
                  </label>
                )}
              </>
            )}
            {original && !removing && (
              <EditImpact data={data} original={original} classifying={classifying} impact={impact} />
            )}
            <ErrorText message={(method === 'csv' && fileError) || error} />
            <div className="form-actions">
              <button className="btn" type="button" onClick={close}>
                Cancel
              </button>
              <button
                type="submit"
                className={removing ? 'btn destructive' : 'btn primary'}
                disabled={!removing && !classifying && (!canSubmit || (method === 'csv' && !csv.trim()))}
              >
                {busy && <RefreshCw size={14} className="spin" />}
                {busy
                  ? 'Processing…'
                  : removing
                    ? 'Delete evidence'
                    : classifying
                      ? 'Save classification'
                      : method === 'csv'
                        ? 'Import CSV'
                        : adding
                          ? 'Save evidence'
                          : 'Save changes'}
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </Modal>
  )
}
