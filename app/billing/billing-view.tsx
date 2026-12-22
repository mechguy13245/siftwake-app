import { PlanReview } from '../../lib/payments/plan-review'
export async function BillingView({ searchParams, autoCheckout = false }: { autoCheckout?: boolean; searchParams: Promise<{ plan?: string }> }) {
  const selected = (await searchParams).plan ?? ''

  return (
    <PlanReview
      app="Siftwake"
      selected={typeof selected === "string" ? selected : ""}
      autoCheckout={autoCheckout}
      site="https://siftwake.vercel.app"
      login="/login"
      summary="Compare customer feedback, track competitors and build briefs from your research. Existing source permissions and workspace limits apply."
    />
  )
}
