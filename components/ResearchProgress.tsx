'use client'

import { useEffect, useState } from 'react'
import styles from './ResearchProgress.module.css'

type Mode = 'research' | 'monitoring'
type Theme = readonly [title: string, detail: string]

// Themes describe the work without claiming finished stages. Research reads public
// websites and web search only, so no theme mentions ads, reviews or social posts.
const themes: Record<Mode, (site: string) => Theme[]> = {
  research: (site) => [
    ['Reading ' + site, 'Understanding your product, who it serves and the problem it solves.'],
    [
      'Searching the web for products like yours',
      'Finding relevant competitors and their official websites.',
    ],
    ['Reading competitor websites', 'Looking at how each product describes itself.'],
    ['Collecting features and pricing', 'Noting vendor claims about plans, prices and features.'],
    ['Linking every claim to its source', 'Each observation keeps its page link and date.'],
  ],
  monitoring: (site) => [
    ['Revisiting monitored websites', 'Opening ' + site + ' and each saved competitor page again.'],
    ['Comparing with your baseline', 'Each page is compared with its last successful check.'],
    ['Keeping dates and sources', 'Every change keeps its page link and the date it was found.'],
    ['Counting only real changes', 'Pages that can’t be opened never count as changes.'],
  ],
}
const orbiting = [0, 1, 2, 3]

function hostname(url: string) {
  const value = url.trim()
  try {
    return new URL(/^https?:\/\//i.test(value) ? value : 'https://' + value).hostname.replace(/^www\./, '')
  } catch {
    return value
  }
}

export function ResearchProgress({ url, mode = 'research' }: { url: string; mode?: Mode }) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const started = Date.now()
    setElapsed(0)
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000)
    return () => window.clearInterval(timer)
  }, [url, mode])
  const domain = hostname(url)
  const list = themes[mode](domain || 'your website')
  // The opening theme shows once; the rest rotate so a long run never looks restarted.
  const step = Math.floor(elapsed / 5)
  const current = step && 1 + ((step - 1) % (list.length - 1))
  const [title, detail] = list[current]
  const time = Math.floor(elapsed / 60) + ':' + String(elapsed % 60).padStart(2, '0')
  return (
    <section
      className={styles.progress}
      data-mode={mode}
      aria-label={mode === 'research' ? 'Website research in progress' : 'Website check in progress'}
      // A programmatic focus target for forms that this progress replaces.
      tabIndex={-1}
    >
      <div className={styles.topline}>
        <span className={styles.state}>
          <span className={styles.live} aria-hidden />
          {mode === 'research' ? 'Researching' : 'Checking for changes'}
        </span>
        <span className={styles.timer} aria-hidden data-testid="research-elapsed">
          {time} elapsed
        </span>
      </div>
      <div className={styles.scene} aria-hidden>
        <span className={styles.ring} data-ring="outer" />
        <span className={styles.ring} data-ring="main" />
        <span className={styles.ring} data-ring="inner" />
        <span className={styles.wave} />
        <span className={styles.wave} />
        <span className={styles.orbit}>
          {orbiting.map((site) => (
            <span key={site} className={styles.arm}>
              <span className={styles.pulse} />
              <span className={styles.site}>
                <span className={styles.tile} />
              </span>
            </span>
          ))}
        </span>
        <span className={styles.window}>
          <span className={styles.bar}>
            <span className={styles.address}>{domain || 'Your website'}</span>
          </span>
          <span className={styles.lines} />
        </span>
      </div>
      <div className={styles.message} role="status" aria-live="polite" aria-atomic="true">
        <div key={mode + current} className={styles.theme}>
          <p className={styles.title}>{title}</p>
          <p className={styles.detail}>{detail}</p>
        </div>
      </div>
      <p className={styles.note}>
        {elapsed >= 45
          ? 'Still working. Some websites take longer to respond.'
          : 'This can take a few minutes. Keep this window open.'}
      </p>
    </section>
  )
}
