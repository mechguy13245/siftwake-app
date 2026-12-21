import { PlanReview } from '../../lib/payments/plan-review'
export const metadata = { title: 'Billing · Siftwake', robots: { index: false, follow: false } }
export default async function Billing({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const selected = (await searchParams).plan ?? ''

  return (
    <PlanReview
      app="Siftwake"
      selected={selected}
      site="https://siftwake.vercel.app"
      login="/login"
      summary="Compare customer feedback, track competitors and build briefs from your research. Existing source permissions and workspace limits apply."
    />
  )
}
