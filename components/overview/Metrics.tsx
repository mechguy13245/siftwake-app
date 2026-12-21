import { ArrowRight } from 'lucide-react'
import styles from './Metrics.module.css'

export type Metric = {
  id: string
  value: number
  label: string
  /** One short line derived from the same records as the count. */
  detail?: string
  onSelect: () => void
}

/** A row of counts. Each tile opens the content it counts; none of them start research. */
export function Metrics({ items }: { items: Metric[] }) {
  return (
    <div className={styles.metrics}>
      {items.map((item) => (
        <button type="button" key={item.id} className={styles.metric} onClick={item.onSelect}>
          <span className={styles.value}>{item.value.toLocaleString('en-US')}</span>{' '}
          <span className={styles.text}>
            <span className={styles.label}>{item.label}</span>{' '}
            {item.detail && <span className={styles.detail}>{item.detail}</span>}
          </span>
          <ArrowRight size={14} className={styles.arrow} aria-hidden />
        </button>
      ))}
    </div>
  )
}
