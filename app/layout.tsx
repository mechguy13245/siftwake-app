import '@fontsource-variable/bricolage-grotesque/index.css'
import '@fontsource-variable/inter/index.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import '../public/brand/tokens.css'
import './globals.css'
import type { ReactNode } from 'react'

export const metadata = {
  title: 'Siftwake · Research studio',
  openGraph: {
    title: 'Siftwake · Research studio',
    images: [
      {
        url: 'https://siftwake-app.vercel.app/share.png',
        width: 1200,
        height: 630,
        alt: 'Siftwake — Know what to build next.',
      },
    ],
  },
  icons: { icon: '/brand/favicon.svg' },
  description:
    'Compare competitor feedback, review the evidence and decide what to test next in your private Siftwake studio.',
}
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
