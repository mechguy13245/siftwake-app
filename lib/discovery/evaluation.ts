import { CompetitorResearchError, type researchCompetitors } from './intelligence'
import { normalizeSiteUrl, SiteReadError, type SitePage } from './site'
import type {
  DiscoveryDiagnostics,
  DiscoveryEvaluationMetrics,
  DiscoveryEvaluationPublication,
} from '../mastra/discovery'
import type { ResearchDiagnostics } from './intelligence'

export type DiscoveryReport = Awaited<ReturnType<typeof researchCompetitors>>
type Candidate = { name: string; url: string }
export type DiscoveryEvaluationCase = {
  id: string
  input?: string
  label: string
  aliases: string[]
  categoryGroups: string[][]
  audience: string[]
  relevance: string[]
  candidates: Candidate[]
  minimumKnown: number
  identity: 'verified' | 'unverified' | 'ambiguous'
  reference: string
  suite?: 'regression' | 'yc'
  ycProfile?: string
  officialHosts?: string[]
}

// Authored independently of generated reports. Candidate lists are anchors, not
// an exhaustive or ranked market map. New plausible competitors require review.
export const discoveryEvaluationCases: DiscoveryEvaluationCase[] = [
  {
    id: 'buttercut',
    input: 'https://buttercut.ai/',
    label: 'Buttercut — video editing',
    aliases: ['Buttercut'],
    identity: 'verified',
    categoryGroups: [
      ['video', 'reel', 'clip'],
      ['edit', 'caption', 'subtitle'],
    ],
    audience: ['creator', 'editor', 'marketer', 'social'],
    relevance: ['video', 'caption', 'subtitle', 'reel', 'clip'],
    minimumKnown: 1,
    candidates: [
      { name: 'VEED', url: 'https://www.veed.io/' },
      { name: 'CapCut', url: 'https://www.capcut.com/' },
      { name: 'Captions', url: 'https://www.captions.ai/' },
      { name: 'Kapwing', url: 'https://www.kapwing.com/' },
      { name: 'Submagic', url: 'https://www.submagic.co/' },
      { name: 'Wisecut', url: 'https://www.wisecut.ai/' },
    ],
    reference: 'https://buttercut.ai/',
  },
  {
    id: 'schedule',
    input: 'https://schedule.app/',
    label: 'schedule.app — identity unverified',
    aliases: [],
    identity: 'unverified',
    categoryGroups: [],
    audience: [],
    relevance: [],
    candidates: [],
    minimumKnown: 0,
    reference: 'https://schedule.app/',
  },
  {
    id: 'frnd',
    input: 'https://frnd.app/',
    label: 'FRND — social audio and friendship',
    aliases: ['FRND'],
    identity: 'verified',
    categoryGroups: [
      ['social', 'friend', 'connect'],
      ['audio', 'voice', 'chat'],
    ],
    audience: ['people', 'young', 'adult', 'friend', 'indian', 'social'],
    relevance: ['friend', 'voice', 'audio', 'social', 'chat'],
    minimumKnown: 1,
    candidates: [
      { name: 'Yubo', url: 'https://www.yubo.live/' },
      { name: 'Wakie', url: 'https://wakie.com/' },
      { name: 'Clubhouse', url: 'https://www.clubhouse.com/' },
      { name: 'ShareChat', url: 'https://sharechat.com/' },
      { name: 'Azar', url: 'https://azarlive.com/' },
      { name: 'Hello Yo', url: 'https://helloyo.sg/' },
    ],
    reference: 'https://frnd.app/',
  },
  {
    id: 'cal',
    suite: 'regression',
    input: 'https://cal.com/',
    label: 'Cal.com — appointment scheduling',
    aliases: ['Cal.com', 'Cal'],
    identity: 'verified',
    categoryGroups: [
      ['schedul', 'booking'],
      ['meeting', 'appointment', 'calendar'],
    ],
    audience: ['individual', 'team', 'business', 'professional', 'developer'],
    relevance: ['schedul', 'booking', 'appointment', 'calendar'],
    minimumKnown: 1,
    candidates: [
      { name: 'Calendly', url: 'https://calendly.com/' },
      { name: 'SavvyCal', url: 'https://savvycal.com/' },
      { name: 'YouCanBookMe', url: 'https://youcanbook.me/' },
      { name: 'Doodle', url: 'https://doodle.com/' },
      { name: 'Acuity Scheduling', url: 'https://acuityscheduling.com/' },
      { name: 'Setmore', url: 'https://www.setmore.com/' },
    ],
    reference: 'https://cal.com/',
  },
  {
    id: 'tldv',
    suite: 'regression',
    input: 'https://tldv.io/',
    label: 'tl;dv — meeting notes and transcription',
    aliases: ['tl;dv', 'tldv'],
    identity: 'verified',
    categoryGroups: [
      ['meeting', 'call'],
      ['transcri', 'note', 'record', 'summar'],
    ],
    audience: ['team', 'sales', 'meeting', 'professional', 'business'],
    relevance: ['meeting', 'transcri', 'note', 'record', 'call'],
    minimumKnown: 1,
    candidates: [
      { name: 'Otter', url: 'https://otter.ai/' },
      { name: 'Fireflies', url: 'https://fireflies.ai/' },
      { name: 'Fathom', url: 'https://fathom.video/' },
      { name: 'Read AI', url: 'https://www.read.ai/' },
      { name: 'Grain', url: 'https://grain.com/' },
      { name: 'Avoma', url: 'https://www.avoma.com/' },
    ],
    reference: 'https://tldv.io/',
  },
  {
    id: 'linear',
    suite: 'regression',
    input: 'https://linear.app/',
    label: 'Linear — software product development',
    aliases: ['Linear'],
    identity: 'verified',
    categoryGroups: [
      ['software', 'developer', 'engineering', 'product development'],
      ['issue', 'project', 'product development', 'planning'],
    ],
    audience: ['engineering', 'developer', 'software', 'product team'],
    relevance: [
      'software',
      'issue',
      'project',
      'engineering',
      'product development',
      'product work',
      'code review',
    ],
    minimumKnown: 1,
    candidates: [
      { name: 'Jira', url: 'https://www.atlassian.com/software/jira/' },
      { name: 'Shortcut', url: 'https://www.shortcut.com/' },
      { name: 'Asana', url: 'https://asana.com/' },
      { name: 'ClickUp', url: 'https://clickup.com/' },
      { name: 'Plane', url: 'https://plane.so/' },
      { name: 'GitHub Issues', url: 'https://github.com/features/issues/' },
    ],
    reference: 'https://linear.app/',
  },
  {
    id: 'wave',
    suite: 'regression',
    input: 'https://www.waveapps.com/',
    label: 'Wave — small-business accounting',
    aliases: ['Wave'],
    identity: 'verified',
    categoryGroups: [
      ['account', 'bookkeep'],
      ['invoic', 'finance', 'financial'],
    ],
    audience: ['small business', 'freelanc', 'entrepreneur', 'self employed', 'micro business'],
    relevance: ['account', 'bookkeep', 'invoic', 'financ'],
    minimumKnown: 1,
    candidates: [
      { name: 'QuickBooks', url: 'https://quickbooks.intuit.com/' },
      { name: 'Xero', url: 'https://www.xero.com/' },
      { name: 'FreshBooks', url: 'https://www.freshbooks.com/' },
      { name: 'Zoho Books', url: 'https://www.zoho.com/books/' },
      { name: 'Sage', url: 'https://www.sage.com/' },
    ],
    reference: 'https://www.waveapps.com/',
  },
  {
    id: 'khan',
    suite: 'regression',
    input: 'https://www.khanacademy.org/',
    label: 'Khan Academy — learning and education',
    aliases: ['Khan Academy'],
    identity: 'verified',
    categoryGroups: [
      ['learn', 'educat', 'tutor'],
      ['math', 'student', 'school', 'course', 'lesson'],
    ],
    audience: ['student', 'learner', 'teacher', 'school', 'parent'],
    relevance: ['learn', 'educat', 'math', 'course', 'tutor', 'student'],
    minimumKnown: 1,
    candidates: [
      { name: 'IXL', url: 'https://www.ixl.com/' },
      { name: 'CK-12', url: 'https://www.ck12.org/' },
      { name: 'Brilliant', url: 'https://brilliant.org/' },
      { name: 'Coursera', url: 'https://www.coursera.org/' },
      { name: 'edX', url: 'https://www.edx.org/' },
      { name: 'Study.com', url: 'https://study.com/' },
    ],
    reference: 'https://www.khanacademy.org/',
  },
]

function marketCase(
  id: string,
  name: string,
  input: string,
  categoryGroups: string[][],
  audience: string[],
  relevance: string[],
  candidates: [string, string][],
  ycSlug?: string,
): DiscoveryEvaluationCase {
  return {
    id,
    label: name,
    input,
    aliases: [name],
    categoryGroups,
    audience,
    relevance,
    candidates: candidates.map(([candidate, url]) => ({ name: candidate, url })),
    minimumKnown: 1,
    identity: 'verified',
    reference: input,
    ...(ycSlug ? { suite: 'yc', ycProfile: 'https://www.ycombinator.com/companies/' + ycSlug } : {}),
  }
}

discoveryEvaluationCases.push(
  marketCase(
    'scalio',
    'Scalio',
    'https://scalio.app/',
    [
      ['market', 'social media'],
      ['automat', 'content', 'advertis', 'post'],
    ],
    ['business', 'marketer', 'entrepreneur'],
    ['market', 'social', 'post', 'advertis'],
    [
      ['Predis', 'https://predis.ai/'],
      ['Ocoya', 'https://www.ocoya.com/'],
      ['Buffer', 'https://buffer.com/'],
      ['SocialBee', 'https://socialbee.com/'],
    ],
  ),
  marketCase(
    'seekho',
    'Seekho',
    'https://seekho.in/',
    [
      ['learn', 'educat', 'skill'],
      ['video', 'short', 'course'],
    ],
    ['indian', 'hindi', 'learner', 'adult', 'student'],
    ['learn', 'skill', 'educat', 'course'],
    [
      ['Udemy', 'https://www.udemy.com/'],
      ['Skillshare', 'https://www.skillshare.com/'],
      ['Josh Talks', 'https://www.joshtalks.com/'],
      ['Kuku FM', 'https://kukufm.com/'],
    ],
  ),
  marketCase(
    'runable',
    'Runable',
    'https://runable.com/',
    [
      ['agent', 'assistant'],
      ['business', 'automat', 'task', 'workflow'],
    ],
    ['business', 'entrepreneur', 'team', 'professional', 'creator'],
    ['agent', 'automat', 'business', 'task', 'workflow'],
    [
      ['Manus', 'https://manus.im/'],
      ['Genspark', 'https://www.genspark.ai/'],
      ['Lindy', 'https://www.lindy.ai/'],
      ['ChatGPT', 'https://chatgpt.com/'],
    ],
  ),
  marketCase(
    'heyaway',
    'Away',
    'https://www.heyaway.ai/',
    [
      ['travel', 'flight'],
      ['book', 'plan', 'assistant', 'negotiat'],
    ],
    ['travel', 'consumer', 'individual', 'professional'],
    ['travel', 'flight', 'itinerar', 'booking'],
    [
      ['Mindtrip', 'https://mindtrip.ai/'],
      ['Layla', 'https://justasklayla.ai/'],
      ['GuideGeek', 'https://guidegeek.com/'],
      ['Expedia', 'https://www.expedia.com/'],
    ],
  ),
  marketCase(
    'stripe',
    'Stripe',
    'https://stripe.com/',
    [
      ['payment', 'financial infrastructure'],
      ['business', 'process', 'bill', 'merchant'],
    ],
    ['business', 'developer', 'merchant', 'enterprise'],
    ['payment', 'merchant', 'billing', 'financial'],
    [
      ['Adyen', 'https://www.adyen.com/'],
      ['Checkout.com', 'https://www.checkout.com/'],
      ['PayPal', 'https://www.paypal.com/'],
      ['Square', 'https://squareup.com/'],
    ],
    'stripe',
  ),
  marketCase(
    'airbnb',
    'Airbnb',
    'https://www.airbnb.com/',
    [
      ['travel', 'accommodation', 'vacation', 'stay'],
      ['marketplace', 'rental', 'book', 'lodging'],
    ],
    ['travel', 'guest', 'host', 'consumer'],
    ['travel', 'rental', 'accommodation', 'lodging', 'booking'],
    [
      ['Vrbo', 'https://www.vrbo.com/'],
      ['Booking.com', 'https://www.booking.com/'],
      ['Expedia', 'https://www.expedia.com/'],
    ],
    'airbnb',
  ),
  marketCase(
    'dropbox',
    'Dropbox',
    'https://www.dropbox.com/',
    [
      ['file', 'document'],
      ['storage', 'shar', 'sync', 'collaborat'],
    ],
    ['team', 'business', 'individual', 'professional'],
    ['file', 'storage', 'document', 'collaborat'],
    [
      ['Box', 'https://www.box.com/'],
      ['Google Drive', 'https://drive.google.com/'],
      ['OneDrive', 'https://www.microsoft.com/en-us/microsoft-365/onedrive/'],
    ],
    'dropbox',
  ),
  marketCase(
    'gitlab',
    'GitLab',
    'https://about.gitlab.com/',
    [
      ['software', 'devops', 'devsecops', 'developer'],
      ['lifecycle', 'code', 'delivery', 'orchestrat'],
    ],
    ['developer', 'engineering', 'software', 'enterprise'],
    ['code', 'software', 'devops', 'developer', 'ci cd'],
    [
      ['GitHub', 'https://github.com/'],
      ['Bitbucket', 'https://bitbucket.org/'],
      ['Azure DevOps', 'https://azure.microsoft.com/en-us/products/devops/'],
    ],
    'gitlab',
  ),
  marketCase(
    'zapier',
    'Zapier',
    'https://zapier.com/',
    [
      ['automat', 'orchestrat'],
      ['workflow', 'integrat', 'app', 'agent'],
    ],
    ['business', 'team', 'operator', 'professional'],
    ['workflow', 'automat', 'integrat', 'ipaas', 'connects apps', 'app connection', 'orchestrat'],
    [
      ['Make', 'https://www.make.com/'],
      ['n8n', 'https://n8n.io/'],
      ['Workato', 'https://www.workato.com/'],
      ['IFTTT', 'https://ifttt.com/'],
    ],
    'zapier',
  ),
  marketCase(
    'webflow',
    'Webflow',
    'https://webflow.com/',
    [
      ['website', 'web design', 'site build'],
      ['build', 'design', 'visual', 'cms'],
    ],
    ['designer', 'marketer', 'business', 'agency', 'team'],
    ['website', 'web design', 'site', 'cms'],
    [
      ['Framer', 'https://www.framer.com/'],
      ['Wix', 'https://www.wix.com/'],
      ['Squarespace', 'https://www.squarespace.com/'],
      ['WordPress', 'https://wordpress.com/'],
    ],
    'webflow',
  ),
  marketCase(
    'retool',
    'Retool',
    'https://retool.com/',
    [
      ['internal', 'enterprise', 'business'],
      ['app', 'tool', 'software'],
    ],
    ['developer', 'enterprise', 'engineering', 'business', 'team'],
    ['internal', 'app', 'business software'],
    [
      ['Appsmith', 'https://www.appsmith.com/'],
      ['Budibase', 'https://budibase.com/'],
      ['ToolJet', 'https://www.tooljet.com/'],
      ['Superblocks', 'https://www.superblocks.com/'],
    ],
    'retool',
  ),
  marketCase(
    'posthog',
    'PostHog',
    'https://posthog.com/',
    [
      ['product', 'developer'],
      ['analytic', 'experiment', 'replay'],
    ],
    ['developer', 'engineer', 'product team'],
    ['analytic', 'replay', 'experiment', 'feature flag'],
    [
      ['Mixpanel', 'https://mixpanel.com/'],
      ['Amplitude', 'https://amplitude.com/'],
      ['Heap', 'https://www.heap.io/'],
      ['Pendo', 'https://www.pendo.io/'],
    ],
    'posthog',
  ),
  marketCase(
    'supabase',
    'Supabase',
    'https://supabase.com/',
    [
      ['database', 'postgres', 'backend'],
      ['platform', 'service', 'development'],
    ],
    ['developer', 'engineering', 'startup', 'team'],
    ['database', 'backend', 'postgres', 'authentication'],
    [
      ['Firebase', 'https://firebase.google.com/'],
      ['Appwrite', 'https://appwrite.io/'],
      ['Nhost', 'https://nhost.io/'],
      ['Neon', 'https://neon.tech/'],
    ],
    'supabase',
  ),
  marketCase(
    'deel',
    'Deel',
    'https://www.deel.com/',
    [
      ['global', 'international', 'workforce'],
      ['payroll', 'employment', 'hr', 'hiring'],
    ],
    ['business', 'hr', 'employer', 'team', 'enterprise'],
    ['payroll', 'employment', 'hr', 'hiring'],
    [
      ['Remote', 'https://remote.com/'],
      ['Oyster', 'https://www.oysterhr.com/'],
      ['Papaya Global', 'https://www.papayaglobal.com/'],
      ['Rippling', 'https://www.rippling.com/'],
    ],
    'deel',
  ),
  marketCase(
    'brex',
    'Brex',
    'https://www.brex.com/',
    [
      ['spend', 'corporate', 'business'],
      ['card', 'expense', 'finance', 'bank'],
    ],
    ['business', 'finance', 'enterprise', 'startup', 'company'],
    ['spend', 'expense', 'corporate card', 'finance'],
    [
      ['Ramp', 'https://ramp.com/'],
      ['Airbase', 'https://www.airbase.com/'],
      ['Navan', 'https://navan.com/'],
      ['Rho', 'https://www.rho.co/'],
    ],
    'brex',
  ),
  marketCase(
    'rippling',
    'Rippling',
    'https://www.rippling.com/',
    [
      ['workforce', 'employee', 'hr'],
      ['manage', 'payroll', 'platform'],
    ],
    ['business', 'hr', 'employer', 'team', 'enterprise'],
    ['hr', 'employee', 'workforce', 'payroll'],
    [
      ['Workday', 'https://www.workday.com/'],
      ['BambooHR', 'https://www.bamboohr.com/'],
      ['Gusto', 'https://gusto.com/'],
      ['Deel', 'https://www.deel.com/'],
    ],
    'rippling',
  ),
  marketCase(
    'faire',
    'Faire',
    'https://www.faire.com/',
    [
      ['wholesale', 'retail'],
      ['marketplace', 'brand', 'sourcing'],
    ],
    ['retailer', 'brand', 'business', 'shop'],
    ['wholesale', 'retailer', 'sourcing', 'supplier'],
    [
      ['Ankorstore', 'https://www.ankorstore.com/'],
      ['Orderchamp', 'https://www.orderchamp.com/'],
      ['Alibaba', 'https://www.alibaba.com/'],
    ],
    'faire',
  ),
  marketCase(
    'flexport',
    'Flexport',
    'https://www.flexport.com/',
    [
      ['freight', 'logistic'],
      ['forward', 'supply chain', 'ship'],
    ],
    ['business', 'shipper', 'importer', 'exporter', 'brand'],
    ['freight', 'logistic', 'supply chain', 'ship', 'forwarding'],
    [
      ['Forto', 'https://forto.com/'],
      ['Freightos', 'https://www.freightos.com/'],
      ['Kuehne+Nagel', 'https://www.kuehne-nagel.com/'],
      ['DHL', 'https://www.dhl.com/'],
    ],
    'flexport',
  ),
  marketCase(
    'algolia',
    'Algolia',
    'https://www.algolia.com/',
    [
      ['search', 'retrieval'],
      ['platform', 'api', 'discovery'],
    ],
    ['developer', 'business', 'enterprise', 'commerce', 'team'],
    ['search', 'retrieval', 'discovery'],
    [
      ['Elastic', 'https://www.elastic.co/'],
      ['Meilisearch', 'https://www.meilisearch.com/'],
      ['Typesense', 'https://typesense.org/'],
      ['Coveo', 'https://www.coveo.com/'],
    ],
    'algolia',
  ),
  marketCase(
    'benchling',
    'Benchling',
    'https://www.benchling.com/',
    [
      ['biotech', 'life science', 'scientific', 'lab'],
      ['research', 'r d', 'data', 'workflow'],
    ],
    ['scientist', 'biotech', 'research', 'lab'],
    ['lab', 'research', 'scientific', 'biotech', 'r d'],
    [
      ['Dotmatics', 'https://www.dotmatics.com/'],
      ['Sapio Sciences', 'https://www.sapiosciences.com/'],
      ['Labguru', 'https://www.labguru.com/'],
      ['SciNote', 'https://www.scinote.net/'],
    ],
    'benchling',
  ),
  marketCase(
    'vanta',
    'Vanta',
    'https://www.vanta.com/',
    [
      ['security', 'trust', 'compliance'],
      ['automat', 'monitor', 'manage'],
    ],
    ['business', 'security', 'compliance', 'enterprise', 'startup', 'team'],
    ['compliance', 'security', 'soc 2', 'trust'],
    [
      ['Drata', 'https://drata.com/'],
      ['Secureframe', 'https://secureframe.com/'],
      ['Sprinto', 'https://sprinto.com/'],
      ['Scytale', 'https://scytale.ai/'],
    ],
    'vanta',
  ),
  marketCase(
    'clipboard',
    'Clipboard',
    'https://www.clipboard.com/',
    [
      ['healthcare', 'nurs'],
      ['staff', 'shift', 'marketplace'],
    ],
    ['healthcare', 'facility', 'facilit', 'nurse', 'professional'],
    ['staff', 'shift', 'healthcare', 'nurse'],
    [
      ['ShiftKey', 'https://www.shiftkey.com/'],
      ['ShiftMed', 'https://www.shiftmed.com/'],
      ['IntelyCare', 'https://www.intelycare.com/'],
      ['Nursa', 'https://nursa.com/'],
    ],
    'clipboard-health',
  ),
  marketCase(
    'speak',
    'Speak',
    'https://www.speak.com/',
    [
      ['language', 'english'],
      ['learn', 'tutor', 'practice'],
    ],
    ['learn', 'student', 'adult', 'language', 'people'],
    ['language', 'speaking', 'tutor', 'learn'],
    [
      ['Duolingo', 'https://www.duolingo.com/'],
      ['Babbel', 'https://www.babbel.com/'],
      ['ELSA Speak', 'https://elsaspeak.com/'],
      ['Praktika', 'https://praktika.ai/'],
    ],
    'speak',
  ),
  marketCase(
    'meesho',
    'Meesho',
    'https://www.meesho.com/',
    [
      ['commerce', 'shop', 'retail', 'merchandise'],
      ['marketplace', 'platform', 'online'],
    ],
    ['indian', 'consumer', 'shopper', 'seller', 'business'],
    ['commerce', 'shopping', 'retail', 'marketplace'],
    [
      ['Flipkart', 'https://www.flipkart.com/'],
      ['Amazon India', 'https://www.amazon.in/'],
      ['Shopsy', 'https://www.shopsy.in/'],
      ['Snapdeal', 'https://www.snapdeal.com/'],
    ],
    'meesho',
  ),
)

export const primaryDiscoveryEvaluationCases = discoveryEvaluationCases.filter(
  (item) => item.suite !== 'regression',
)

export type EvaluationCheck = { id: string; passed: boolean; detail: string }
export type ReaderOutcome = 'read' | 'blocked' | 'unreachable' | 'unreadable' | 'parked' | 'not-attempted'
export type EvaluationStatus =
  | 'passed'
  | 'partial'
  | 'failed'
  | 'blocked'
  | 'ambiguous'
  | 'unreachable'
  | 'unreadable'
  | 'parked'
  | 'unverified'
  | 'timeout'
  | 'provider-error'
export type DiscoveryEvaluationResult = {
  id: string
  label: string
  input?: string
  status: EvaluationStatus
  path: 'website' | 'search-fallback' | 'none'
  readerOutcome: ReaderOutcome
  error?: string
  latencyMs: number
  readerMs: number
  researchMs: number
  providerCalls: number
  researchAttempts: number
  checks: EvaluationCheck[]
  knownCompetitors: string[]
  report?: DiscoveryReport
  trace?: DiscoveryDiagnostics
  providerDiagnostics?: ResearchDiagnostics
  evaluationPublication?: DiscoveryEvaluationPublication
}
export type EvaluationServices = {
  read: (input: string, signal: AbortSignal) => Promise<SitePage>
  research: (page: SitePage, signal: AbortSignal) => Promise<DiscoveryReport>
  researchUrl?: (input: string, signal: AbortSignal) => Promise<DiscoveryReport>
  providerCalls?: () => number
  traced?: (work: () => Promise<void>) => Promise<void>
  outcome?: (status: EvaluationStatus, reader: ReaderOutcome) => void
  diagnostics?: () => { trace?: DiscoveryDiagnostics; providerDiagnostics?: ResearchDiagnostics }
}

/** Publish only checks that were actually recorded, without rescoring a saved run. */
export function discoveryEvaluationMetrics(checks: EvaluationCheck[]): DiscoveryEvaluationMetrics {
  const supported = new Set<keyof DiscoveryEvaluationMetrics>([
    'identity',
    'target-url',
    'category',
    'audience',
    'competitor-count',
    'distinct-products',
    'public-urls',
    'official-citations',
    'target-citations',
    'relevance',
    'market-anchors',
    'observation-sources',
    'claim-attribution',
  ])
  const metrics: DiscoveryEvaluationMetrics = {}
  for (const check of checks) {
    const key = check.id as keyof DiscoveryEvaluationMetrics
    if (supported.has(key) && typeof check.passed === 'boolean') metrics[key] = check.passed ? 1 : 0
  }
  return metrics
}

const normalized = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const anyTerm = (value: string, terms: string[]) =>
  terms.some((term) => normalized(value).includes(normalized(term)))
function host(value: string) {
  try {
    return new URL(normalizeSiteUrl(value)).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}
function official(page: string, source: string) {
  const left = host(page),
    right = host(source)
  return !!left && !!right && (left === right || right.endsWith('.' + left))
}
function publicHttps(value: string) {
  try {
    return value.startsWith('https://') && normalizeSiteUrl(value).length > 0
  } catch {
    return false
  }
}

export function assessDiscoveryReport(testCase: DiscoveryEvaluationCase, report: DiscoveryReport) {
  const checks: EvaluationCheck[] = []
  const add = (id: string, passed: boolean, detail: string) => checks.push({ id, passed, detail })
  const identity = normalized(report.profile.name)
  add(
    'identity',
    testCase.identity === 'verified' &&
      testCase.aliases.some(
        (name) => identity === normalized(name) || identity.startsWith(normalized(name) + ' '),
      ),
    'Product identity must match the independently established official product.',
  )
  add(
    'target-url',
    !!testCase.input &&
      [host(testCase.input), ...(testCase.officialHosts ?? [])].includes(host(report.profile.url)),
    'Research must remain attached to the submitted product domain.',
  )
  const category = report.profile.category + ' ' + report.profile.summary
  add(
    'category',
    testCase.categoryGroups.length > 0 && testCase.categoryGroups.every((terms) => anyTerm(category, terms)),
    'Each independently authored category dimension must be present.',
  )
  add(
    'audience',
    anyTerm(report.profile.audience, testCase.audience),
    'Audience must overlap the product’s independently established users.',
  )
  const competitors = report.competitors
  add(
    'competitor-count',
    competitors.length >= 3 && competitors.length <= 5,
    'Require three to five evidenced alternatives; an HTTP 200 or empty list is insufficient.',
  )
  const hosts = competitors.map((item) => host(item.url))
  const names = competitors.map((item) => normalized(item.name))
  add(
    'distinct-products',
    hosts.every(Boolean) &&
      new Set(hosts).size === hosts.length &&
      new Set(names).size === names.length &&
      !hosts.includes(host(report.profile.url)),
    'Competitors must be distinct public products and exclude the target.',
  )
  add(
    'public-urls',
    competitors.every(
      (item) => publicHttps(item.url) && item.citations.every((citation) => publicHttps(citation.url)),
    ),
    'Every competitor and citation must use a public HTTPS URL.',
  )
  add(
    'official-citations',
    competitors.length > 0 &&
      competitors.every((item) => item.citations.some((citation) => official(item.url, citation.url))),
    'Every competitor needs a citation on its official domain; directories alone are insufficient.',
  )
  add(
    'target-citations',
    !!report.profile.citations?.some((citation) => official(report.profile.url, citation.url)),
    'The target identity requires an official product citation, including on the search fallback path.',
  )
  add(
    'relevance',
    competitors.length > 0 &&
      competitors.every((item) => item.reason.length >= 24 && anyTerm(item.reason, testCase.relevance)),
    'Each overlap explanation must identify a use case in the expected market.',
  )
  const known = testCase.candidates
    .filter((candidate) => competitors.some((item) => host(candidate.url) === host(item.url)))
    .map((candidate) => candidate.name)
  add(
    'market-anchors',
    known.length >= testCase.minimumKnown && testCase.minimumKnown > 0,
    `Matched ${known.length} independently listed alternatives; require ${testCase.minimumKnown}. Unknown alternatives are not automatically wrong.`,
  )
  const products = new Map([report.profile, ...competitors].map((item) => [item.name, item.url]))
  add(
    'observation-sources',
    report.observations.every((item) => {
      const url = products.get(item.product)
      return !!url && publicHttps(item.url) && official(url, item.url)
    }),
    'Any observations must reference the corresponding official product domain.',
  )
  add(
    'claim-attribution',
    report.observations.every((item) =>
      /^(?:Vendor claim observed|According to|The vendor|[\w ;.-]+ (?:claims|advertises|describes))/i.test(
        item.detail,
      ),
    ),
    'Vendor claims must be attributed, rather than presented as independent proof.',
  )
  return { checks, knownCompetitors: known, passed: checks.every((item) => item.passed) }
}

function siteFailure(error: unknown): Exclude<ReaderOutcome, 'read' | 'not-attempted' | 'parked'> {
  if (!(error instanceof SiteReadError)) return 'unreachable'
  if (/crawl|automated|browser verification|do not allow/i.test(error.message)) return 'blocked'
  if (/little readable|HTML|encoding|too large|redirects too many/i.test(error.message)) return 'unreadable'
  return 'unreachable'
}
function parked(page: SitePage) {
  return /(?:domain (?:name )?(?:is )?for sale|buy this domain|domain has been parked|parked domain)/i.test(
    page.title + '\n' + page.text.slice(0, 1000),
  )
}
const safeMessages: Record<string, string> = {
  blocked: 'The website did not permit this direct automated read.',
  unreachable: 'The public website could not be reached or read.',
  unreadable: 'The website did not expose enough readable product content.',
  parked: 'The supplied domain appears parked or for sale; product research was not attempted.',
  ambiguous: 'An exact official product URL is required; no identity was assumed.',
  unverified: 'The product identity needs independent confirmation before this case can pass.',
  timeout: 'The evaluation exceeded its per-case deadline.',
  'provider-error': 'Grounded competitor research did not complete successfully.',
  partial: 'Research returned a useful but incomplete set of grounded competitors.',
}

export async function evaluateDiscoveryCase(
  testCase: DiscoveryEvaluationCase,
  services: EvaluationServices,
  options: { deadlineMs?: number } = {},
): Promise<DiscoveryEvaluationResult> {
  const started = performance.now()
  const initialCalls = services.providerCalls?.() ?? 0
  const controller = new AbortController()
  const result: DiscoveryEvaluationResult = {
    id: testCase.id,
    label: testCase.label,
    input: testCase.input,
    status: 'failed',
    path: 'none',
    readerOutcome: 'not-attempted',
    latencyMs: 0,
    readerMs: 0,
    researchMs: 0,
    providerCalls: 0,
    researchAttempts: 0,
    checks: [],
    knownCompetitors: [],
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  let phase: { key: 'readerMs' | 'researchMs'; started: number } | undefined
  const deadlineError = new CompetitorResearchError('timeout')
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => {
        if (phase) result[phase.key] = Math.round(performance.now() - phase.started)
        controller.abort()
        reject(deadlineError)
      },
      Math.max(1, Math.min(150000, options.deadlineMs ?? 125000)),
    )
  })
  // Trace initialization can itself outlast a very short evaluation deadline.
  // Retain the rejection for the race without an early unhandled rejection.
  void deadline.catch(() => {})
  try {
    const work = async () => {
      if (controller.signal.aborted) throw deadlineError
      if (testCase.identity === 'ambiguous' || !testCase.input) {
        result.status = 'ambiguous'
        return
      }
      let input: string
      try {
        input = normalizeSiteUrl(testCase.input)
      } catch {
        result.status = 'unreachable'
        result.readerOutcome = 'unreachable'
        return
      }
      let page: SitePage | undefined
      const reading = performance.now()
      phase = { key: 'readerMs', started: reading }
      try {
        page = await services.read(input, controller.signal)
        if (controller.signal.aborted) return
        result.readerOutcome = parked(page) ? 'parked' : page.text.trim().length < 40 ? 'unreadable' : 'read'
      } catch (error) {
        if (!controller.signal.aborted) result.readerOutcome = siteFailure(error)
      } finally {
        if (!controller.signal.aborted) result.readerMs = Math.round(performance.now() - reading)
        phase = undefined
      }
      if (controller.signal.aborted) return
      if (result.readerOutcome === 'parked') {
        result.status = 'parked'
        return
      }
      if (result.readerOutcome !== 'read' && !services.researchUrl) {
        result.status =
          result.readerOutcome === 'blocked'
            ? 'blocked'
            : result.readerOutcome === 'unreadable'
              ? 'unreadable'
              : 'unreachable'
        return
      }
      const researching = performance.now()
      phase = { key: 'researchMs', started: researching }
      result.researchAttempts++
      result.path = result.readerOutcome === 'read' ? 'website' : 'search-fallback'
      try {
        const report =
          result.path === 'website'
            ? await services.research(page!, controller.signal)
            : await services.researchUrl!(input, controller.signal)
        if (controller.signal.aborted) return
        result.report = report
        if (testCase.identity !== 'verified') {
          result.status = 'unverified'
          return
        }
        const assessment = assessDiscoveryReport(testCase, report)
        result.checks = assessment.checks
        result.knownCompetitors = assessment.knownCompetitors
        const failed = assessment.checks.filter((check) => !check.passed)
        const incomplete =
          report.competitors.length > 0 &&
          report.competitors.length < 3 &&
          failed.every((check) => check.id === 'competitor-count')
        result.status =
          incomplete || (assessment.passed && report.diagnostics?.status === 'partial')
            ? 'partial'
            : assessment.passed
              ? 'passed'
              : 'failed'
      } finally {
        if (!controller.signal.aborted) result.researchMs = Math.round(performance.now() - researching)
        phase = undefined
      }
    }
    const tracedWork = async () => {
      try {
        await Promise.race([deadline, work()])
        services.outcome?.(result.status, result.readerOutcome)
      } finally {
        if (timer) clearTimeout(timer)
      }
    }
    // The trace wrapper owns its finally/flush. A timed-out evaluation still
    // awaits its completion callback before taking the immutable result snapshot.
    await (services.traced ? services.traced(tracedWork) : tracedWork())
  } catch (error) {
    result.status =
      controller.signal.aborted || (error instanceof CompetitorResearchError && error.code === 'timeout')
        ? 'timeout'
        : error instanceof CompetitorResearchError && error.code === 'target_unverified'
          ? 'unverified'
          : 'provider-error'
  } finally {
    if (timer) clearTimeout(timer)
    result.latencyMs = Math.round(performance.now() - started)
    result.providerCalls = Math.max(0, (services.providerCalls?.() ?? 0) - initialCalls)
    Object.assign(result, services.diagnostics?.())
  }
  if (result.status !== 'passed' && result.status !== 'failed') result.error = safeMessages[result.status]
  return structuredClone(result)
}

export async function runDiscoveryEvaluations(
  cases: DiscoveryEvaluationCase[],
  services: (testCase: DiscoveryEvaluationCase) => EvaluationServices,
  options: {
    concurrency?: number
    deadlineMs?: number
    onResult?: (result: DiscoveryEvaluationResult) => void | Promise<void>
  } = {},
) {
  if (cases.length > 27) throw new Error('Select at most 27 explicit product cases per evaluation run.')
  if (new Set(cases.map((item) => item.id)).size !== cases.length)
    throw new Error('Evaluation cases must be unique.')
  if (options.concurrency !== undefined && !Number.isFinite(options.concurrency))
    throw new Error('Concurrency must be finite.')
  const concurrency = Math.max(1, Math.min(2, Math.floor(options.concurrency ?? 1)))
  const results: DiscoveryEvaluationResult[] = new Array(cases.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(concurrency, cases.length) }, async () => {
      for (;;) {
        const index = next++
        if (index >= cases.length) return
        results[index] = await evaluateDiscoveryCase(cases[index], services(cases[index]), options)
        await options.onResult?.(results[index])
      }
    }),
  )
  return results
}

type Fixture = {
  name: string
  category: string
  audience: string
  text: string
  competitors: [string, string, string][]
}
// Synthetic reports are intentionally authored separately from the expectations.
// They exercise evaluation mechanics; only --live measures the actual provider.
const fixtures: Record<string, Fixture> = {
  buttercut: {
    name: 'Buttercut',
    category: 'Short-form video editing and captions',
    audience: 'Social media creators',
    text: 'Buttercut edits creator videos and adds subtitles for social clips.',
    competitors: [
      ['Kapwing', 'https://www.kapwing.com/', 'Browser video editing and subtitle tools for creators.'],
      ['VEED', 'https://www.veed.io/', 'Online video editing, captions and social clips.'],
      ['CapCut', 'https://www.capcut.com/', 'Video editing and captions for short social videos.'],
    ],
  },
  frnd: {
    name: 'FRND',
    category: 'Social voice chat and friendship',
    audience: 'Young adults making friends',
    text: 'FRND connects people through voice chat and social friendship.',
    competitors: [
      ['Wakie', 'https://wakie.com/', 'Voice conversations and social connections with new people.'],
      ['Yubo', 'https://www.yubo.live/', 'Social discovery and chat to find new friends.'],
      ['Clubhouse', 'https://www.clubhouse.com/', 'Social audio conversations and community voice rooms.'],
    ],
  },
  cal: {
    name: 'Cal.com',
    category: 'Appointment and meeting scheduling',
    audience: 'Teams and independent professionals',
    text: 'Cal.com coordinates appointment bookings and meeting calendars.',
    competitors: [
      ['Calendly', 'https://calendly.com/', 'Meeting scheduling and appointment booking for teams.'],
      ['SavvyCal', 'https://savvycal.com/', 'Scheduling links and calendar coordination for meetings.'],
      ['Doodle', 'https://doodle.com/', 'Group scheduling and meeting availability polling.'],
    ],
  },
  tldv: {
    name: 'tl;dv',
    category: 'Meeting transcription and notes',
    audience: 'Sales teams and meeting participants',
    text: 'tl;dv records meetings, transcribes calls and summarizes notes.',
    competitors: [
      ['Otter', 'https://otter.ai/', 'Meeting transcription and shared call notes.'],
      ['Fireflies', 'https://fireflies.ai/', 'Meeting recordings, transcription and searchable notes.'],
      ['Fathom', 'https://fathom.video/', 'Meeting summaries and notes from recorded calls.'],
    ],
  },
  linear: {
    name: 'Linear',
    category: 'Software issue tracking and product planning',
    audience: 'Software engineering and product teams',
    text: 'Linear organizes software issues, product projects and engineering plans.',
    competitors: [
      [
        'Jira',
        'https://www.atlassian.com/software/jira/',
        'Software issue tracking and engineering project planning.',
      ],
      [
        'Shortcut',
        'https://www.shortcut.com/',
        'Software development projects and issue tracking for teams.',
      ],
      ['Plane', 'https://plane.so/', 'Software issue tracking and product project management.'],
    ],
  },
  wave: {
    name: 'Wave',
    category: 'Accounting, bookkeeping and invoicing',
    audience: 'Small businesses and freelancers',
    text: 'Wave provides small-business accounting, invoices and bookkeeping.',
    competitors: [
      ['Xero', 'https://www.xero.com/', 'Small-business accounting, invoicing and bookkeeping.'],
      ['FreshBooks', 'https://www.freshbooks.com/', 'Accounting and invoicing for small businesses.'],
      [
        'QuickBooks',
        'https://quickbooks.intuit.com/',
        'Business accounting, invoices and financial reports.',
      ],
    ],
  },
  khan: {
    name: 'Khan Academy',
    category: 'Online education and math lessons',
    audience: 'Students, teachers and parents',
    text: 'Khan Academy provides learning resources and math lessons for students.',
    competitors: [
      ['IXL', 'https://www.ixl.com/', 'Student learning and math practice for schools.'],
      ['CK-12', 'https://www.ck12.org/', 'Education lessons and learning resources for students.'],
      ['Brilliant', 'https://brilliant.org/', 'Interactive math and science learning courses.'],
    ],
  },
}

function synthetic(
  name: string,
  category: string,
  audience: string,
  text: string,
  overlap: string,
  alternatives: [string, string][],
): Fixture {
  return {
    name,
    category,
    audience,
    text,
    competitors: alternatives.map(([product, url]) => [product, url, overlap]),
  }
}
Object.assign(fixtures, {
  scalio: synthetic(
    'Scalio',
    'Social media marketing automation',
    'Small business owners and marketers',
    'Scalio creates marketing posts, manages replies and runs advertising for businesses.',
    'Social marketing content creation and scheduled posts for businesses.',
    [
      ['Buffer', 'https://buffer.com/'],
      ['Ocoya', 'https://www.ocoya.com/'],
      ['Predis', 'https://predis.ai/'],
    ],
  ),
  seekho: synthetic(
    'Seekho',
    'Short-video learning and skill education',
    'Hindi-speaking learners in India',
    'Seekho offers short learning videos for everyday skills and education.',
    'Short learning courses and skill education for adult learners.',
    [
      ['Skillshare', 'https://www.skillshare.com/'],
      ['Udemy', 'https://www.udemy.com/'],
      ['Josh Talks', 'https://www.joshtalks.com/'],
    ],
  ),
  runable: synthetic(
    'Runable',
    'AI business agent and workflow automation',
    'Entrepreneurs and business teams',
    'Runable uses AI agents to complete business tasks and automate workflows.',
    'AI agents and workflow automation for business tasks.',
    [
      ['Genspark', 'https://www.genspark.ai/'],
      ['Manus', 'https://manus.im/'],
      ['Lindy', 'https://www.lindy.ai/'],
    ],
  ),
  heyaway: synthetic(
    'Away',
    'Conversational travel and flight booking assistant',
    'Travelers planning trips',
    'Away helps travelers plan trips and book flights using conversational assistance.',
    'Travel planning and booking assistance for consumer trips.',
    [
      ['Layla', 'https://justasklayla.ai/'],
      ['Mindtrip', 'https://mindtrip.ai/'],
      ['GuideGeek', 'https://guidegeek.com/'],
    ],
  ),
  stripe: synthetic(
    'Stripe',
    'Business payments and billing infrastructure',
    'Merchants and software developers',
    'Stripe helps businesses process payments and manage billing.',
    'Payment processing and merchant billing infrastructure for businesses.',
    [
      ['Checkout.com', 'https://www.checkout.com/'],
      ['Adyen', 'https://www.adyen.com/'],
      ['Square', 'https://squareup.com/'],
    ],
  ),
  airbnb: synthetic(
    'Airbnb',
    'Travel accommodation rental marketplace',
    'Travelers, guests and hosts',
    'Airbnb connects travelers and hosts for accommodation bookings.',
    'Travel accommodation and vacation rental booking for consumers.',
    [
      ['Booking.com', 'https://www.booking.com/'],
      ['Vrbo', 'https://www.vrbo.com/'],
      ['Expedia', 'https://www.expedia.com/'],
    ],
  ),
  dropbox: synthetic(
    'Dropbox',
    'Cloud file storage and collaboration',
    'Business teams and individuals',
    'Dropbox stores, synchronizes and shares files for collaborative work.',
    'Cloud file storage, sharing and document collaboration for teams.',
    [
      ['Box', 'https://www.box.com/'],
      ['OneDrive', 'https://www.microsoft.com/en-us/microsoft-365/onedrive/'],
      ['Google Drive', 'https://drive.google.com/'],
    ],
  ),
  gitlab: synthetic(
    'GitLab',
    'DevSecOps software lifecycle and code delivery platform',
    'Software engineering teams',
    'GitLab supports code collaboration and software delivery across the lifecycle.',
    'Software code collaboration and development lifecycle delivery tools.',
    [
      ['GitHub', 'https://github.com/'],
      ['Azure DevOps', 'https://azure.microsoft.com/en-us/products/devops/'],
      ['Bitbucket', 'https://bitbucket.org/'],
    ],
  ),
  zapier: synthetic(
    'Zapier',
    'Workflow automation and app integration',
    'Business teams and operators',
    'Zapier connects apps to automate business workflows.',
    'App integration and workflow automation for business operations.',
    [
      ['n8n', 'https://n8n.io/'],
      ['Make', 'https://www.make.com/'],
      ['Workato', 'https://www.workato.com/'],
    ],
  ),
  webflow: synthetic(
    'Webflow',
    'Visual website design and CMS builder',
    'Designers and marketing teams',
    'Webflow builds and manages websites with visual design tools.',
    'Visual website building, design and content management for businesses.',
    [
      ['Framer', 'https://www.framer.com/'],
      ['Squarespace', 'https://www.squarespace.com/'],
      ['Wix', 'https://www.wix.com/'],
    ],
  ),
  retool: synthetic(
    'Retool',
    'Internal business application development platform',
    'Enterprise developers and engineering teams',
    'Retool helps developers build internal business apps and operational tools.',
    'Internal business application development with database-connected tools.',
    [
      ['Budibase', 'https://budibase.com/'],
      ['ToolJet', 'https://www.tooljet.com/'],
      ['Appsmith', 'https://www.appsmith.com/'],
    ],
  ),
  posthog: synthetic(
    'PostHog',
    'Product analytics and experimentation',
    'Software developers and product teams',
    'PostHog combines product analytics, session replay and experiments.',
    'Product analytics, session replay and experimentation for digital products.',
    [
      ['Amplitude', 'https://amplitude.com/'],
      ['Mixpanel', 'https://mixpanel.com/'],
      ['Heap', 'https://www.heap.io/'],
    ],
  ),
  supabase: synthetic(
    'Supabase',
    'Postgres database and backend development platform',
    'Developers building applications',
    'Supabase offers Postgres databases and backend services for applications.',
    'Application backend services, databases and authentication for developers.',
    [
      ['Appwrite', 'https://appwrite.io/'],
      ['Firebase', 'https://firebase.google.com/'],
      ['Nhost', 'https://nhost.io/'],
    ],
  ),
  deel: synthetic(
    'Deel',
    'Global payroll and employment platform',
    'Employers and HR teams',
    'Deel supports international hiring, payroll and workforce management.',
    'Global employment, payroll and hiring operations for distributed teams.',
    [
      ['Oyster', 'https://www.oysterhr.com/'],
      ['Remote', 'https://remote.com/'],
      ['Papaya Global', 'https://www.papayaglobal.com/'],
    ],
  ),
  brex: synthetic(
    'Brex',
    'Corporate cards and expense management',
    'Startup and enterprise finance teams',
    'Brex provides company cards and tools for controlling business spending.',
    'Corporate cards, spend management and expense automation for businesses.',
    [
      ['Ramp', 'https://ramp.com/'],
      ['Navan', 'https://navan.com/'],
      ['Airbase', 'https://www.airbase.com/'],
    ],
  ),
  rippling: synthetic(
    'Rippling',
    'Employee and workforce management platform',
    'HR teams and business employers',
    'Rippling manages employee information, payroll and workforce operations.',
    'Employee HR, payroll and workforce administration for businesses.',
    [
      ['BambooHR', 'https://www.bamboohr.com/'],
      ['Workday', 'https://www.workday.com/'],
      ['Gusto', 'https://gusto.com/'],
    ],
  ),
  faire: synthetic(
    'Faire',
    'Wholesale marketplace for independent retail brands',
    'Retailers and independent brands',
    'Faire connects retailers with brands for wholesale product sourcing.',
    'Wholesale product sourcing and supplier marketplaces for retailers.',
    [
      ['Orderchamp', 'https://www.orderchamp.com/'],
      ['Ankorstore', 'https://www.ankorstore.com/'],
      ['Alibaba', 'https://www.alibaba.com/'],
    ],
  ),
  flexport: synthetic(
    'Flexport',
    'Freight forwarding and supply-chain logistics',
    'Shippers, importers and businesses',
    'Flexport coordinates freight shipping and supply-chain logistics.',
    'Freight forwarding, shipping and supply-chain logistics for businesses.',
    [
      ['Forto', 'https://forto.com/'],
      ['Freightos', 'https://www.freightos.com/'],
      ['DHL', 'https://www.dhl.com/'],
    ],
  ),
  algolia: synthetic(
    'Algolia',
    'Search and retrieval API platform',
    'Developers and commerce businesses',
    'Algolia supplies search and retrieval tools for digital products.',
    'Search APIs, retrieval and discovery experiences for digital products.',
    [
      ['Typesense', 'https://typesense.org/'],
      ['Meilisearch', 'https://www.meilisearch.com/'],
      ['Elastic', 'https://www.elastic.co/'],
    ],
  ),
  benchling: synthetic(
    'Benchling',
    'Biotech scientific data and research workflow platform',
    'Scientists and biotechnology research teams',
    'Benchling organizes scientific research data and laboratory workflows.',
    'Scientific research data and lab workflow management for biotechnology.',
    [
      ['Labguru', 'https://www.labguru.com/'],
      ['Sapio Sciences', 'https://www.sapiosciences.com/'],
      ['Dotmatics', 'https://www.dotmatics.com/'],
    ],
  ),
  vanta: synthetic(
    'Vanta',
    'Security compliance automation and monitoring',
    'Security and compliance teams at businesses',
    'Vanta automates security compliance evidence and continuous monitoring.',
    'Security compliance automation and continuous control monitoring.',
    [
      ['Secureframe', 'https://secureframe.com/'],
      ['Drata', 'https://drata.com/'],
      ['Sprinto', 'https://sprinto.com/'],
    ],
  ),
  clipboard: synthetic(
    'Clipboard',
    'Healthcare shift staffing marketplace',
    'Healthcare facilities and nursing professionals',
    'Clipboard fills open healthcare shifts with qualified professionals.',
    'Healthcare staffing and open-shift marketplaces for facilities.',
    [
      ['ShiftMed', 'https://www.shiftmed.com/'],
      ['ShiftKey', 'https://www.shiftkey.com/'],
      ['IntelyCare', 'https://www.intelycare.com/'],
    ],
  ),
  speak: synthetic(
    'Speak',
    'AI language learning and speaking practice',
    'Language learners and adult students',
    'Speak offers language lessons and conversational speaking practice.',
    'Language learning and speaking practice with digital tutoring.',
    [
      ['Babbel', 'https://www.babbel.com/'],
      ['Duolingo', 'https://www.duolingo.com/'],
      ['ELSA Speak', 'https://elsaspeak.com/'],
    ],
  ),
  meesho: synthetic(
    'Meesho',
    'Online shopping and commerce marketplace',
    'Indian consumers and small-business sellers',
    'Meesho connects Indian shoppers and sellers through an online marketplace.',
    'Online shopping and commerce marketplaces for Indian consumers.',
    [
      ['Shopsy', 'https://www.shopsy.in/'],
      ['Flipkart', 'https://www.flipkart.com/'],
      ['Amazon India', 'https://www.amazon.in/'],
    ],
  ),
})

export function offlineEvaluationServices(testCase: DiscoveryEvaluationCase): EvaluationServices {
  const fixture = fixtures[testCase.id]
  const report = (): DiscoveryReport => {
    if (!fixture) throw new CompetitorResearchError('invalid_response')
    return {
      profile: {
        name: fixture.name,
        url: testCase.input!,
        category: fixture.category,
        audience: fixture.audience,
        summary: fixture.text,
        citations: [{ url: testCase.input!, title: fixture.name + ' official product' }],
      },
      competitors: fixture.competitors.map(([name, url, reason]) => ({
        name,
        url,
        reason,
        relationship: 'direct',
        citations: [{ url, title: name + ' official product' }],
      })),
      observations: [
        {
          product: fixture.name,
          kind: 'positioning',
          title: fixture.category,
          detail: 'Vendor claim observed 2026-12-19: ' + fixture.text,
          url: testCase.input!,
        },
      ],
    }
  }
  return {
    async read() {
      if (testCase.id === 'schedule') throw new SiteReadError('The website blocks automated access.')
      if (testCase.id === 'khan') throw new SiteReadError('This page has too little readable public content.')
      if (!fixture) throw new SiteReadError('The public website could not be reached.')
      return {
        url: testCase.input!,
        title: fixture.name,
        description: fixture.text,
        text: fixture.text,
        links: [],
        fetchedAt: '2026-12-19T12:00:00.000Z',
      }
    },
    async research() {
      return report()
    },
    ...(testCase.id === 'khan'
      ? {
          async researchUrl() {
            return report()
          },
        }
      : {}),
    providerCalls: () => 0,
  }
}
