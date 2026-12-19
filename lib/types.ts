export type Kind = 'review' | 'support' | 'interview' | 'survey' | 'event' | 'release' | 'social'
export type RecordInput = {
  text: string
  product: string
  kind: Kind
  date: string // ISO timestamp UTC
  country?: string
  language?: string
  rating?: number
  version?: string
  url?: string
  externalId?: string // stable per source
  numerator?: number
  denominator?: number // optional first-party event totals
}
export type Sentiment = 'positive' | 'negative' | 'mixed' | 'neutral'
export type Evidence = RecordInput & {
  classification?: { theme: string; sentiment: Sentiment; by: string; at: string }
  id: string
  sourceId: string
  revision: number
  importedAt: string
  expiresAt: string
}
export type Provider = 'manual' | 'apple' | 'play' | 'reddit' | 'licensed' | 'gnome'
export type Source = {
  id: string
  name: string
  provider: Provider
  product: string // manual can cover multiple products
  configKey: string // upper snake ENV prefix
  policy: string // agreement reference
  retentionDays: number
  exportAllowed: boolean
  expires: string // yyyy-mm-dd
  complete: boolean // unfiltered review feed
  enabled: boolean
  lastSuccess?: string
  lastError?: string
  since?: string // continuous coverage start ISO
}
export type Competitor = { name: string; job: string; url?: string }
export type Product = {
  name: string
  question: string
  country: string
  due: string
  options: string
  competitors: Competitor[]
}
export type AnalysisInput = { product: Product; evidence: Evidence[]; sources: Source[]; now: string }
export type Observation = {
  evidenceId: string
  sentiment: Sentiment | 'review'
  theme: string
  excerpt: string
  action?: string
  goal?: string
  barrier?: string
  benefit?: string
  workaround?: string
}
export type Trend = {
  product: string
  sourceId: string
  country: string
  language: string
  recent: number
  totalRecent: number
  prior: number
  totalPrior: number
  alert: boolean
  reason: string
}
export type Finding = {
  id: string
  title: string
  summary: string
  theme: string
  confidence: 'low' | 'medium' | 'high'
  evidenceIds: string[]
  counterIds: string[]
  recommendation: 'test' | 'interview' | 'watch' | 'hold'
  hypothesis: string
  test: string
  metric: string
  guardrail: string
  trends: Trend[]
}
export type Analysis = {
  rankingVersion?: number
  focus?: { ids: string[]; count: number; themes: string[]; marketCount: number }
  model: string
  generatedAt: string
  findings: Finding[]
  observations: Observation[]
  summary: string
}
export type Role = 'owner' | 'analyst' | 'reviewer'
export type DecisionRecord = {
  action: 'test' | 'interview' | 'watch' | 'dismiss' | 'hold'
  status: 'planned' | 'shipped' | 'reviewed' | 'dismissed' | 'invalidated'
  owner: string
  due: string
  hypothesis: string
  test: string
  metric: string
  baseline: string
  guardrail: string
  notes: string
  createdAt: string
  shippedAt?: string
  result?: string
  followUp?: string
  numerator?: number
  denominator?: number
  reviewer: string
  reviews?: {
    date: string
    result: string
    numerator?: number
    denominator?: number
    followUp: string
    nextDue?: string
  }[]
}
export type Decision = DecisionRecord & {
  id: string
  findingId: string
  title: string
  evidenceIds: string[]
  corrections?: { at: string; by: string; previous: DecisionRecord }[]
  evidenceChanges?: { at: string; evidenceId: string; revision: number; fields: string[] }[]
}
export type Run = {
  market?: { country: string; matched: number; other: number; unknown: number }
  id: string
  sourceId: string
  at: string
  status: 'success' | 'failed' | 'partial'
  accepted: number
  duplicates: number
  updated: number
  deleted: number
  errors: string[]
}
export type Workspace = {
  id: string
  demo: boolean
  setupRequired?: boolean
  discovery?: import('./discovery/types').Discovery
  product: Product
  revision: number
  sources: Source[]
  evidence: Evidence[]
  analysis?: Analysis
  analysisError?: string
  decisions: Decision[]
  runs: Run[]
  approved?: { by: string; at: string }
  configStatus: Record<string, boolean>
  lastScheduled?: string
}
export type Account = { name: string; role: Role; local: boolean }
export type Overview = {
  evidence: number
  findings: number
  top?: string
  due: string
  planned: number
  followUps: number
  issues: number
  approved: boolean
  needsRefresh: boolean
  country: string
  /** Saved website research, so portfolio views never show it as empty. */
  website?: {
    status: 'ready' | 'partial' | 'failed'
    competitors: number
    changes: number
    monitoring: boolean
    lastChecked: string
    nextCheck?: string
  }
}
export type ResearchRun = {
  traceId: string
  at: string
  durationMs: number
  analysisMs: number
  validationMs: number
  evaluationMs: number
  records: number
  findings: number
  citationCoverage: number
  classifiedShare: number
  counterpointShare: number
  validation: number
  exportState: 'local' | 'flushed' | 'failed'
  status: 'ok' | 'error'
}
export type Diagnostics = {
  mastra: boolean
  gateway: boolean
  supabase: boolean
  scheduler: 'inngest' | 'vercel' | 'local' | 'off'
  runs: ResearchRun[]
  discoveryRuns?: import('./mastra/discovery').DiscoveryDiagnostics[]
  history: 'supabase' | 'workspace' | 'unavailable'
}
export type Snapshot = {
  diagnostics?: Diagnostics
  members?: Member[]
  user: Account
  workspaces: { id: string; name: string; demo: boolean; overview?: Overview }[]
  workspace: Workspace
}
export type Act = (
  action: string,
  params?: Record<string, unknown>,
) => Promise<{ message?: string; run?: Run; key?: string; markdown?: string; savedId?: string }>
export type ControlProps = {
  data: Snapshot
  act: Act
  busy: boolean
  tab: 'watchlist' | 'sources' | 'settings'
}
export type Member = { id: string; name: string; role: 'analyst' | 'reviewer'; expires: string }
