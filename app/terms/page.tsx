import Link from 'next/link'
import { PublicPage } from '@/components/PublicPage'

export const metadata = { title: 'Terms and acceptable use · Siftwake' }

export default function Terms() {
  return (
    <PublicPage title="Terms and acceptable use">
      <p>Siftwake is a digital product research workspace operated by Helion Studio LLC. Create an account to use the private studio. The <Link href="/sample-brief">public sample brief</Link> is available without an account.</p>
      <h2>Research you may run</h2>
      <p>Only import, retain, analyze, and share material you have permission to use for that purpose. Follow source licences, platform terms, applicable law, and any conditions attached to participant consent. Use exports only when your source permissions allow it.</p>
      <p>Do not bypass access controls, scrape restricted sources, upload unauthorized private or sensitive information, impersonate others, or use Siftwake to harass people or conduct unlawful surveillance. Keep access keys private and limit invitations to authorized collaborators.</p>
      <h2>Plans and billing</h2>
      <p>Prices and billing intervals are shown on the <Link href="/pricing">pricing page</Link>. Paid subscriptions renew monthly unless cancelled. Review the checkout total and applicable taxes before paying. See <Link href="/refunds">refunds and cancellation</Link> for billing help.</p>
      <p>Optional <Link href="/pricing#credit-terms">credit packs</Link> add to your Siftwake balance only. Credits cannot be spent yet and do not change subscription limits.</p>
      <h2>Review the output</h2>
      <p>Check source records before using research findings. AI-assisted grouping and competitor discovery can be incomplete or inaccurate. Your team is responsible for reviewing evidence and deciding how to act on it.</p>
      <p>Questions about these terms or alleged misuse can be sent to <a href="mailto:team@helion.agency">team@helion.agency</a>.</p>
    </PublicPage>
  )
}
