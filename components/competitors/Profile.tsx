import type { ReactNode } from 'react'
import { ArrowRight, CircleAlert } from 'lucide-react'
import type { Discovery, SiteObservation } from '../../lib/discovery/types'
import { Modal, formatCount, formatDate } from '../ui'
import { SourceLink, checked, domain, kindLabels, observationText } from '../research'
import type { ProductRow } from './model'
import { CheckStatus, RelationshipTag } from './parts'
import styles from '../Competitors.module.css'

const kinds = Object.keys(kindLabels) as SiteObservation['kind'][]

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className={styles.profileSection}>
      <h3>
        {title}
        {count !== undefined && <span className={styles.headCount}>{count}</span>}
      </h3>
      {children}
    </section>
  )
}

function Sources({ citations }: { citations?: { url: string; title: string }[] }) {
  if (!citations?.length) return null
  return (
    <div className={styles.sources}>
      <h4 className={styles.groupLabel}>Sources</h4>
      <ul>
        {citations.map((citation, i) => (
          <li key={citation.url + i}>
            <SourceLink url={citation.url}>{citation.title || 'Source ' + (i + 1)}</SourceLink>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Full research record for one product. Opening it never changes data. */
export function Profile({
  row,
  discovery,
  setUp,
  close,
  openEvidence,
}: {
  row: ProductRow
  discovery: Discovery
  /** Customer research is set up, so evidence can be opened. */
  setUp: boolean
  close: () => void
  openEvidence: (product: string) => void
}) {
  const { competitor, records } = row
  const profile = discovery.profile
  return (
    <Modal
      title={row.name}
      overline={competitor ? 'Competitor profile' : 'Product profile'}
      close={close}
      wide
    >
      <div className={styles.profile}>
        <dl className={styles.profileFacts}>
          <div>
            <dt>Website</dt>
            <dd>
              <SourceLink url={row.url}>{domain(row.url)}</SourceLink>
            </dd>
          </div>
          <div>
            <dt>Relationship</dt>
            <dd>
              <RelationshipTag row={row} />
            </dd>
          </div>
          <div>
            <dt>Website check</dt>
            <dd>
              <CheckStatus row={row} lastChecked={discovery.lastChecked} detailed />
            </dd>
          </div>
        </dl>
        {competitor?.error && (
          <p className={styles.alert}>
            <CircleAlert size={14} aria-hidden />
            <span>Website check: {competitor.error}</span>
          </p>
        )}

        {competitor ? (
          <Section title="Why this competitor">
            <p className={styles.prose}>{competitor.reason}</p>
            <Sources citations={competitor.citations} />
            {competitor.domainVerification && (
              <p className={styles.caveat}>
                {competitor.domainVerification.status === 'directory_match' &&
                competitor.domainVerification.source ? (
                  <>
                    Website also listed in{' '}
                    <SourceLink url={competitor.domainVerification.source}>Wikidata</SourceLink>. This
                    supports the match but does not prove ownership.
                  </>
                ) : (
                  'Suggested website; no unambiguous company-directory match was found.'
                )}
              </p>
            )}
            <p className={styles.caveat}>AI research suggestion. Check the sources before relying on it.</p>
          </Section>
        ) : (
          <Section title="About">
            {profile.category && <p className={styles.category}>{profile.category}</p>}
            <p className={styles.prose}>{profile.summary}</p>
            {profile.audience && (
              <p className={styles.prose}>
                <strong>Audience:</strong> {profile.audience}
              </p>
            )}
            <Sources citations={profile.citations} />
            {discovery.targetSource === 'indexed' && (
              <p className={styles.caveat}>
                Identified from indexed official sources. The direct page did not provide enough usable
                product information.
              </p>
            )}
          </Section>
        )}

        <Section title="Vendor claims" count={row.observations.length}>
          {row.observations.length ? (
            <>
              <p className={styles.sectionNote}>
                What {row.name} says on its own website, dated when observed. Not customer feedback.
              </p>
              {kinds.map((kind) => {
                const items = row.observations.filter((o) => o.kind === kind)
                if (!items.length) return null
                return (
                  <div key={kind} className={styles.claimGroup}>
                    <h4 className={styles.groupLabel}>{kindLabels[kind]}</h4>
                    <ul className={styles.items}>
                      {items.map((o) => (
                        <li key={o.id} className={styles.item}>
                          <b>{o.title}</b>
                          <p>{observationText(o.detail)}</p>
                          <div className={styles.itemFoot}>
                            <span>
                              Vendor claim · <time dateTime={o.observedAt}>{formatDate(o.observedAt)}</time>
                            </span>
                            <SourceLink url={o.url} label={'View source: ' + o.title}>
                              View source
                            </SourceLink>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })}
            </>
          ) : (
            <p className={styles.sectionNote}>No website observations recorded for {row.name} yet.</p>
          )}
        </Section>

        <Section title="Recorded changes" count={row.changes.length}>
          {row.changes.length ? (
            <ul className={styles.items}>
              {row.changes.map((change) => (
                <li key={change.id} className={styles.item}>
                  <b>{change.title}</b>
                  <dl className={styles.diff}>
                    <div>
                      <dt>Before</dt>
                      <dd>{change.before}</dd>
                    </div>
                    <div>
                      <dt>Now</dt>
                      <dd>{change.after}</dd>
                    </div>
                  </dl>
                  <div className={styles.itemFoot}>
                    <span>
                      Detected <time dateTime={change.detectedAt}>{checked(change.detectedAt)}</time>
                    </span>
                    <SourceLink url={change.url} label={'View changed page: ' + change.title}>
                      View changed page
                    </SourceLink>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.sectionNote}>No changes since baseline.</p>
          )}
          <p className={styles.caveat}>Failed or partial website reads never count as changes.</p>
        </Section>

        <Section title="Customer evidence">
          {records.length ? (
            <div className={styles.evidence}>
              <p>
                <b>{formatCount(records.length, 'customer record')}</b>
                {' about ' + row.name}
              </p>
              {setUp && (
                <button type="button" className="btn small" onClick={() => openEvidence(records[0].product)}>
                  View customer evidence <ArrowRight size={14} aria-hidden />
                </button>
              )}
            </div>
          ) : (
            <p className={styles.sectionNote}>No customer evidence has been added for {row.name}.</p>
          )}
        </Section>
      </div>
    </Modal>
  )
}
