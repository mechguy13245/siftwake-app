import { MONTHLY_PLANS } from './payments/catalog'

// Keep the public landing page's #pricing section aligned with this catalogue.
// Prices come from the shared payments core, identical in every app.
const audiences = {
  starter: 'For a founder exploring the next product decision.',
  business: 'For a product team building an ongoing research practice.',
  enterprise: 'For an app studio coordinating research across products.',
} as const

export const plans = MONTHLY_PLANS.map((plan) => ({ ...plan, audience: audiences[plan.key] }))
