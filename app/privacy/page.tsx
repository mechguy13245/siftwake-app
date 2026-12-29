import { PublicPage } from '@/components/PublicPage'

export const metadata = { title: 'Privacy policy · Siftwake' }

export default function Privacy() {
  return (
    <PublicPage title="Privacy policy">
      <p>Helion Studio LLC operates Siftwake. This policy describes how we handle account, workspace, and billing information for the hosted studio and public website.</p>
      <h2>What Siftwake handles</h2>
      <p>Account information includes your email address and sign-in details from Supabase Auth and, if you choose Google sign-in, Google. Workspace data includes research inputs, records you import, source permissions, decisions, and team access. We use this information to operate the workspace, respect permissions, and provide support.</p>
      <h2>Processing and providers</h2>
      <p>The hosted studio uses Vercel and Supabase. Feedback grouping uses a server-side embedding model. When external competitor discovery is configured, the public website information used for that request is sent to the language model and search provider. The payment provider shown at checkout, such as Dodo Payments or Kelviq, handles the transaction and provides the billing information needed to record your purchase and manage your subscription.</p>
      <p>When enabled, PostHog measures visits and checkout steps. Use the public site's Disable analytics link to set your preference there.</p>
      <h2>Retention and requests</h2>
      <p>Imported evidence is subject to the source retention settings in the workspace. We retain account and billing records as needed to operate the service, resolve billing issues, and meet legal obligations. For access, correction, deletion, or other privacy requests, contact <a href="mailto:team@helion.agency">team@helion.agency</a>.</p>
    </PublicPage>
  )
}
