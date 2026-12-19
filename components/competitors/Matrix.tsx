import { useId } from 'react'
import { ChevronRight } from 'lucide-react'
import { Badge } from '../ui'
import { domain } from '../research'
import { ofKind, type ProductRow } from './model'
import { CheckStatus, Claims, LatestChange, RelationshipTag } from './parts'
import styles from '../Competitors.module.css'

type MatrixProps = {
  id: string
  rows: ProductRow[]
  /** Shown in place of competitor rows when the filter leaves none. */
  emptyText?: string
  lastChecked: string
  open: (row: ProductRow) => void
}

function NameButton({ row, open }: { row: ProductRow; open: (row: ProductRow) => void }) {
  // Keep the chevron on the same line as the last word when long names wrap.
  const split = row.name.lastIndexOf(' ') + 1
  return (
    <button type="button" className={styles.nameButton} aria-haspopup="dialog" onClick={() => open(row)}>
      {row.name.slice(0, split)}
      <span className={styles.nameEnd}>
        {row.name.slice(split)}
        <ChevronRight size={14} aria-hidden />
      </span>
    </button>
  )
}

/** Desktop and tablet: one row per product. Phones get cards with the same facts. */
export function Matrix({ id, rows, emptyText, lastChecked, open }: MatrixProps) {
  const caption = useId()
  return (
    <div id={id}>
      <div className={styles.scroller} role="region" aria-labelledby={caption} tabIndex={0}>
        <table className={styles.matrix}>
          <caption id={caption} className={styles.visuallyHidden}>
            Competitor comparison. Positioning, pricing and features are vendor claims from public websites.
          </caption>
          <colgroup>
            <col className={styles.colProduct} />
            <col className={styles.colRelationship} />
          </colgroup>
          <colgroup>
            <col className={styles.colClaim} />
            <col className={styles.colClaim} />
            <col className={styles.colFeatures} />
          </colgroup>
          <colgroup>
            <col className={styles.colChange} />
            <col className={styles.colCheck} />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" rowSpan={2}>
                Product
              </th>
              <th scope="col" rowSpan={2}>
                Relationship
              </th>
              <th scope="colgroup" colSpan={3} className={styles.groupHead}>
                <span>Vendor claims</span>
              </th>
              <th scope="col" rowSpan={2}>
                Latest change
              </th>
              <th scope="col" rowSpan={2}>
                Website check
              </th>
            </tr>
            <tr>
              <th scope="col">Positioning</th>
              <th scope="col">Pricing</th>
              <th scope="col">Features</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} data-own={!row.competitor || undefined}>
                <th scope="row">
                  <div className={styles.product}>
                    <Badge name={row.name} company={!row.competitor} />
                    <div>
                      <NameButton row={row} open={open} />
                      <span className={styles.domain} title={domain(row.url)}>
                        {domain(row.url)}
                      </span>
                    </div>
                  </div>
                </th>
                <td>
                  <RelationshipTag row={row} />
                </td>
                <td>
                  <Claims items={ofKind(row, 'positioning')} />
                </td>
                <td>
                  <Claims items={ofKind(row, 'pricing')} />
                </td>
                <td>
                  <Claims items={ofKind(row, 'feature')} count="feature" />
                </td>
                <td>
                  <LatestChange changes={row.changes} />
                </td>
                <td>
                  <CheckStatus row={row} lastChecked={lastChecked} />
                </td>
              </tr>
            ))}
            {emptyText && (
              <tr>
                <td colSpan={7} className={styles.emptyRow}>
                  {emptyText}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <ul className={styles.cards}>
        {rows.map((row) => (
          <li key={row.key} className={styles.card} data-own={!row.competitor || undefined}>
            <div className={styles.cardHead}>
              <Badge name={row.name} company={!row.competitor} />
              <div>
                <NameButton row={row} open={open} />
                <span className={styles.domain} title={domain(row.url)}>
                  {domain(row.url)}
                </span>
              </div>
              <RelationshipTag row={row} />
            </div>
            <p className={styles.groupLabel}>Vendor claims</p>
            <dl className={styles.facts}>
              <div>
                <dt>Positioning</dt>
                <dd>
                  <Claims items={ofKind(row, 'positioning')} />
                </dd>
              </div>
              <div>
                <dt>Pricing</dt>
                <dd>
                  <Claims items={ofKind(row, 'pricing')} />
                </dd>
              </div>
              <div>
                <dt>Features</dt>
                <dd>
                  <Claims items={ofKind(row, 'feature')} count="feature" />
                </dd>
              </div>
            </dl>
            <dl className={styles.facts} data-separated>
              <div>
                <dt>Latest change</dt>
                <dd>
                  <LatestChange changes={row.changes} />
                </dd>
              </div>
              <div>
                <dt>Website check</dt>
                <dd>
                  <CheckStatus row={row} lastChecked={lastChecked} />
                </dd>
              </div>
            </dl>
          </li>
        ))}
        {emptyText && <li className={styles.emptyRow}>{emptyText}</li>}
      </ul>
    </div>
  )
}
