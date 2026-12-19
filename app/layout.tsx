import '@fontsource-variable/inter/index.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './globals.css'
import type { ReactNode } from 'react'

export const metadata = {
  title: 'Helion Intel   /   Studio research',
  description: 'Private competitive research and product experiments for Helion Studio.',
}
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
