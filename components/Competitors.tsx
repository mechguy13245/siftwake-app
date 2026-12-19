'use client'
import { ArrowRight, Users2 } from 'lucide-react'
import type { Act, Snapshot } from '../lib/types'
import { Empty } from './ui'
import { Landscape } from './competitors/Landscape'
import { Watchlist } from './competitors/Watchlist'
import styles from './Competitors.module.css'

function NoCompetitors({ canResearch, openOverview }: { canResearch: boolean; openOverview: () => void }) {
  return (
    <section className={'panel ' + styles.page}>
      <Empty
        icon={<Users2 size={24} aria-hidden />}
        title="No competitors yet"
        headingLevel={2}
        body={
          canResearch
            ? 'Start with your website to get cited competitor suggestions and watch their pages for changes.'
            : 'A workspace owner can find competitors from your website on the Overview.'
        }
      >
        {canResearch && (
          <button type="button" className="btn primary" onClick={openOverview}>
            Find competitors from your website <ArrowRight size={15} aria-hidden />
          </button>
        )}
      </Empty>
    </section>
  )
}

/**
 * Competitors page (#watchlist): who you compete with, what they claim and what
 * changed. Read-only: filtering and opening profiles never call `act`. The
 * customer-research focus and feedback comparison render below (Control).
 */
export function Competitors({
  data,
  openOverview,
  openEvidence,
  openSources,
}: {
  data: Snapshot
  act: Act
  busy: boolean
  openOverview: () => void
  /** Opens Customer evidence, filtered to one product when given. */
  openEvidence: (product?: string) => void
  openSources: () => void
}) {
  const w = data.workspace
  if (w.discovery)
    return (
      <Landscape
        data={data}
        discovery={w.discovery}
        openOverview={openOverview}
        openEvidence={openEvidence}
        openSources={openSources}
      />
    )
  if (w.product.competitors.length) return <Watchlist data={data} openOverview={openOverview} />
  return <NoCompetitors canResearch={!w.demo && data.user.role === 'owner'} openOverview={openOverview} />
}
