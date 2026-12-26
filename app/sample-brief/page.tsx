import { PublicPage } from '@/components/PublicPage'

export const metadata = {
  title: 'Sample research brief · Siftwake',
  description: 'A public example of a Siftwake decision brief with source quotes and a proposed product experiment.',
}

export default function SampleBrief() {
  return (
    <PublicPage title="Sample research brief">
      <p>This read-only example uses 37 fictional records across six products. It shows what a Siftwake brief delivers before you create an account.</p>
      <section aria-labelledby="finding">
        <h2 id="finding">Finding · Show the cost before a correction</h2>
        <p>Thirteen records relate to correction costs. They include 11 accounts, one VidLash usage observation and one Captions release note. Of the 11 accounts, seven describe complaints, two are neutral and two describe positive experiences.</p>
        <blockquote>
          <p>“I want to fix the narration but I am afraid I will spend all my credits on retries.”</p>
          <footer>Fictional VidLash interview</footer>
        </blockquote>
        <p>In a separate fictional observation, seven of 19 creators stopped a revision after seeing the cost. The records do not establish why they stopped.</p>
      </section>
      <section aria-labelledby="experiment">
        <h2 id="experiment">Proposed experiment</h2>
        <p>Show one group the revision cost and projected balance. Keep the current screen for the other group and charge the same amount in both versions. Compare how many creators finish their first revision within 24 hours.</p>
        <p><a href="https://www.siftwake.org/#brief">Explore the other findings and evidence in the interactive sample</a>.</p>
      </section>
      <section aria-labelledby="methods">
        <h2 id="methods">How Siftwake uses AI</h2>
        <p>A server-side MiniLM embedding model groups related feedback. When configured, competitor discovery uses an Anthropic language model and web search to identify candidates from public website information. Website monitoring compares public page snapshots to flag changes for review.</p>
        <p>People review source records, interpret findings, approve briefs, and decide what to test. An AI suggestion or website claim alone is insufficient evidence of customer sentiment or a product outcome.</p>
      </section>
    </PublicPage>
  )
}
