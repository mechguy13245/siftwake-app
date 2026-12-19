'use client'

import { useEffect, useState } from 'react'
import { Globe2, Radar, ScanSearch, Sparkles } from 'lucide-react'
import styles from './ResearchProgress.module.css'

const research = [
  ['Understanding your product', 'Reading your website for the product, audience and problem you solve.'],
  ['Finding relevant competitors', 'Looking across public websites for products serving a similar need.'],
  [
    'Exploring features and pricing',
    'Researching what these products offer and how they position themselves.',
  ],
  ['Organizing the evidence', 'Bringing competitor suggestions and source links into your workspace.'],
]
const monitoring = [
  ['Revisiting monitored websites', 'Checking the public pages saved in your competitive landscape.'],
  ['Comparing with your baseline', 'Looking for differences from the last successful website check.'],
  ['Keeping the context', 'Keeping original dates and source links alongside recorded changes.'],
  ['Preparing your update', 'Organizing the results of this website check for your workspace.'],
]

export function ResearchProgress({
  url,
  mode = 'research',
}: {
  url: string
  mode?: 'research' | 'monitoring'
}) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const started = Date.now()
    setElapsed(0)
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000)
    return () => window.clearInterval(timer)
  }, [url, mode])
  let domain = url.trim()
  try {
    domain = new URL(/^https?:\/\//i.test(domain) ? domain : 'https://' + domain).hostname.replace(
      /^www\./,
      '',
    )
  } catch {}
  const topics = mode === 'research' ? research : monitoring
  const current = Math.floor(elapsed / 5) % topics.length
  const [title, description] = topics[current]
  const time = Math.floor(elapsed / 60) + ':' + String(elapsed % 60).padStart(2, '0')
  return (
    <section
      className={styles.progress}
      aria-label={mode === 'research' ? 'Website research in progress' : 'Website check in progress'}
    >
      <div className={styles.topline}>
        <span>
          <i aria-hidden /> {mode === 'research' ? 'Research in progress' : 'Checking for changes'}
        </span>
        <span className={styles.timer} aria-hidden data-testid="research-elapsed">
          {time} elapsed
        </span>
      </div>
      <div className={styles.scene} aria-hidden>
        <div className={styles.orbit} />
        <div className={styles.orbitInner} />
        <div className={styles.center}>
          <img src="/brand/mark.svg" alt="" />
        </div>
        <div className={styles.node + ' ' + styles.website}>
          <Globe2 size={18} />
          <span>Product websites</span>
        </div>
        <div className={styles.node + ' ' + styles.competitors}>
          <Radar size={18} />
          <span>Competitors</span>
        </div>
        <div className={styles.node + ' ' + styles.features}>
          <ScanSearch size={18} />
          <span>{mode === 'research' ? 'Features & pricing' : 'Saved baseline'}</span>
        </div>
        <div className={styles.node + ' ' + styles.sources}>
          <Sparkles size={18} />
          <span>Source-backed results</span>
        </div>
        <span className={styles.spark + ' ' + styles.sparkOne} />
        <span className={styles.spark + ' ' + styles.sparkTwo} />
      </div>
      <div className={styles.message} role="status" aria-live="polite" aria-atomic="true">
        <h3>{title}</h3>
        <p>{description}</p>
      </div>
      <div className={styles.bottom}>
        <span className={styles.domain}>
          <Globe2 size={13} aria-hidden /> {domain || 'Your website'}
        </span>
        <span>
          {elapsed >= 45
            ? 'Still working. Some websites take longer to respond.'
            : 'This can take a few minutes. Keep this window open.'}
        </span>
      </div>
    </section>
  )
}
