import Link from 'next/link'
import type { ReactNode } from 'react'
import { PublicResources } from './PublicResources'
import styles from './Pricing.module.css'

export function PublicPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link href="/">Siftwake</Link>
        <Link className="btn" href="/">Studio sign in</Link>
      </header>
      <main className={styles.publicContent}>
        <h1>{title}</h1>
        {children}
      </main>
      <PublicResources />
    </div>
  )
}
