export type SiteProfile = {
  name: string
  url: string
  summary: string
  category: string
  audience: string
  citations?: { url: string; title: string }[]
  /** Result of the latest website check of your own product, like a competitor's. */
  checkedAt?: string
  error?: string
}
export type DiscoveredCompetitor = {
  name: string
  url: string
  reason: string
  relationship: 'direct' | 'adjacent'
  citations: { url: string; title: string }[]
  domainVerification?: {
    status: 'directory_match' | 'unverified'
    source?: string
  }
  checkedAt?: string
  error?: string
}
export type SiteObservation = {
  id: string
  product: string
  kind: 'positioning' | 'pricing' | 'feature' | 'release'
  title: string
  detail: string
  url: string
  observedAt: string
}
export type SiteChange = {
  id: string
  product: string
  title: string
  before: string
  after: string
  url: string
  detectedAt: string
}
export type DiscoveryCoverage = {
  id: 'websites' | 'search' | 'reddit' | 'meta'
  label: string
  status: 'active' | 'partial' | 'not-connected' | 'blocked'
  detail: string
  links?: { label: string; url: string }[]
}
export type Discovery = {
  url: string
  status: 'ready' | 'partial' | 'failed'
  profile: SiteProfile
  competitors: DiscoveredCompetitor[]
  observations: SiteObservation[]
  changes: SiteChange[]
  coverage: DiscoveryCoverage[]
  monitoring: boolean
  lastChecked: string
  nextCheck?: string
  lastDiscovered?: string
  targetSource?: 'website' | 'indexed'
  researchStatus?: 'complete' | 'partial'
  error?: string
}
export type SiteSnapshot = {
  product: string
  url: string
  title: string
  text: string
  fetchedAt: string
}
