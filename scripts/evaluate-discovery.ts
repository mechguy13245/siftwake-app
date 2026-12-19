import { readFile, mkdir, writeFile, stat, appendFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { parseEnv } from 'node:util'
import { createCompetitorResearch, type ResearchDiagnostics } from '../lib/discovery/intelligence'
import {
  withDiscoveryTrace,
  publishDiscoveryEvaluation,
  type DiscoveryTrace,
  type DiscoveryDiagnostics,
} from '../lib/mastra/discovery'
import { readSite } from '../lib/discovery/site'
import {
  discoveryEvaluationCases,
  discoveryEvaluationMetrics,
  primaryDiscoveryEvaluationCases,
  offlineEvaluationServices,
  runDiscoveryEvaluations,
  type DiscoveryEvaluationCase,
  type DiscoveryEvaluationResult,
  type EvaluationServices,
} from '../lib/discovery/evaluation'

function argumentsFor(values: string[]) {
  const options = {
    live: false,
    list: false,
    help: false,
    ids: [] as string[],
    concurrency: 1,
    deadlineMs: 125000,
    out: '',
  }
  for (let i = 0; i < values.length; i++) {
    const value = values[i]
    if (value === '--live') options.live = true
    else if (value === '--list') options.list = true
    else if (value === '--help' || value === '-h') options.help = true
    else if (['--case', '--out', '--concurrency', '--deadline-ms'].includes(value)) {
      const argument = values[++i]
      if (!argument || argument.startsWith('--')) throw new Error('An option value is missing.')
      if (value === '--case') options.ids.push(...argument.split(',').filter(Boolean))
      if (value === '--out') options.out = argument
      if (value === '--concurrency') options.concurrency = Number(argument)
      if (value === '--deadline-ms') options.deadlineMs = Number(argument)
    } else throw new Error('Unknown evaluation option. Use --help.')
  }
  if (!Number.isInteger(options.concurrency) || options.concurrency < 1 || options.concurrency > 2)
    throw new Error('Concurrency must be 1 or 2.')
  if (!Number.isInteger(options.deadlineMs) || options.deadlineMs < 1000 || options.deadlineMs > 150000)
    throw new Error('The per-case deadline must be between 1,000 and 150,000 milliseconds.')
  if (options.ids.some((id) => !discoveryEvaluationCases.some((item) => item.id === id)))
    throw new Error('Unknown case. Use --list to see the available case IDs.')
  if (new Set(options.ids).size !== options.ids.length) throw new Error('Select each case only once.')
  return options
}

async function liveEnvironment() {
  const env = { ...process.env }
  try {
    const local = parseEnv(await readFile(resolve('.env.local'), 'utf8'))
    for (const key of [
      'SIFTWAKE_ANTHROPIC_API_KEY',
      'ANTHROPIC_API_KEY',
      'SIFTWAKE_RESEARCH_MODEL',
      'MASTRA_PROJECT_ID',
      'MASTRA_PLATFORM_ACCESS_TOKEN',
    ])
      if (!env[key] && local[key]) env[key] = local[key]
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
      throw new Error('The private local environment file could not be loaded.')
  }
  for (const key of ['MASTRA_PROJECT_ID', 'MASTRA_PLATFORM_ACCESS_TOKEN'])
    if (env[key]) process.env[key] = env[key]
  return env
}

function liveServices(env: Record<string, string | undefined>): EvaluationServices {
  let providerCalls = 0
  let evaluationSignal: AbortSignal | undefined
  let trace: DiscoveryTrace | undefined
  let traceDiagnostic: DiscoveryDiagnostics | undefined
  let providerDiagnostic: ResearchDiagnostics | undefined
  const research = createCompetitorResearch({
    env,
    timeoutMs: 95000,
    fetch: async (input, init) => {
      providerCalls++
      const signals = [init?.signal, evaluationSignal].filter((signal): signal is AbortSignal => !!signal)
      return fetch(input, { ...init, signal: AbortSignal.any(signals) })
    },
  })
  return {
    traced: (work) =>
      withDiscoveryTrace(
        'discovery',
        async (current) => {
          trace = current
          await work()
        },
        (diagnostic) => {
          traceDiagnostic = diagnostic
        },
      ),
    outcome(status, reader) {
      if (status === 'passed')
        trace?.outcome(
          reader === 'read' ? 'success' : 'partial',
          reader === 'read' ? undefined : 'read_failed',
        )
      else
        trace?.outcome(
          status === 'partial' ? 'partial' : 'failed',
          status === 'partial'
            ? 'research_partial'
            : status === 'unverified'
              ? 'target_unverified'
              : 'report_schema_invalid',
        )
    },
    diagnostics: () => ({ trace: traceDiagnostic, providerDiagnostics: providerDiagnostic }),
    read: (input, signal) =>
      trace
        ? trace.stage('target_read', () => readSite(input, signal), 'read_failed')
        : readSite(input, signal),
    async research(page, signal) {
      evaluationSignal = signal
      return research(page, {
        trace,
        signal,
        onDiagnostic: (diagnostic) => {
          providerDiagnostic = diagnostic
        },
      })
    },
    async researchUrl(input, signal) {
      evaluationSignal = signal
      return research(
        { url: input, title: '', description: '', text: '', links: [], fetchedAt: new Date().toISOString() },
        {
          trace,
          signal,
          onDiagnostic: (diagnostic) => {
            providerDiagnostic = diagnostic
          },
        },
      )
    },
    providerCalls: () => providerCalls,
  }
}

function printResult(result: DiscoveryEvaluationResult) {
  const failed = result.checks.filter((check) => !check.passed).map((check) => check.id)
  console.log(
    JSON.stringify({
      case: result.id,
      status: result.status,
      reader: result.readerOutcome,
      path: result.path,
      latencyMs: result.latencyMs,
      providerCalls: result.providerCalls,
      category: result.report?.profile.category,
      competitors: result.report?.competitors.map((item) => item.name),
      failedChecks: failed,
      error: result.error,
      traceId: result.trace?.traceId,
      traceExport: result.trace?.exportState,
      providerReason: result.providerDiagnostics?.reason,
    }),
  )
}

async function main() {
  const options = argumentsFor(process.argv.slice(2))
  if (options.help) {
    console.log(
      'Usage: node --import tsx scripts/evaluate-discovery.ts [--live] [--case ID[,ID]] [--out FILE] [--concurrency 1|2] [--deadline-ms 1000..150000] [--list]',
    )
    console.log(
      'Default: synthetic offline fixtures, no network and no provider charges. --live is explicit and never enabled automatically by CI.',
    )
    return
  }
  if (options.list) {
    console.log(discoveryEvaluationCases.map((item) => `${item.id}: ${item.label}`).join('\n'))
    return
  }
  const cases = options.ids.length
    ? options.ids.map((id) => discoveryEvaluationCases.find((item) => item.id === id)!)
    : primaryDiscoveryEvaluationCases
  if (options.out) {
    const path = resolve(options.out)
    if (!path.endsWith('.json')) throw new Error('Evaluation output must be a new .json file.')
    try {
      await stat(path)
      throw new Error('Output already exists.')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path + '.partial.jsonl', '', { flag: 'wx', mode: 0o600 })
  }
  const env = options.live ? await liveEnvironment() : undefined
  const services = (item: DiscoveryEvaluationCase) =>
    options.live ? liveServices(env!) : offlineEvaluationServices(item)
  const results = await runDiscoveryEvaluations(cases, services, {
    ...options,
    async onResult(result) {
      if (options.live) {
        const metrics = discoveryEvaluationMetrics(result.checks)
        const scoreCount = Object.keys(metrics).length
        result.evaluationPublication = result.trace?.rootSpanId
          ? await publishDiscoveryEvaluation(result.trace.traceId, result.trace.rootSpanId, metrics)
          : { exportState: scoreCount ? 'local' : 'skipped', scoreCount }
      }
      printResult(result)
      if (options.out)
        await appendFile(resolve(options.out) + '.partial.jsonl', JSON.stringify(result) + '\n', {
          mode: 0o600,
        })
    },
  })
  const summary = {
    cases: results.length,
    researchPassed: results.filter((item) => item.status === 'passed').length,
    researchPartial: results.filter((item) => item.status === 'partial').length,
    qualityFailed: results.filter((item) => item.status === 'failed').length,
    nonResearch: results.filter((item) => !['passed', 'partial', 'failed'].includes(item.status)).length,
    providerCalls: results.reduce((sum, item) => sum + item.providerCalls, 0),
  }
  const report = {
    mode: options.live ? 'live' : 'offline-fixtures',
    generatedAt: new Date().toISOString(),
    limits: { publicUrls: 27, concurrency: options.concurrency, deadlineMs: options.deadlineMs },
    summary,
    results,
  }
  if (options.out) {
    const path = resolve(options.out)
    if (!path.endsWith('.json')) throw new Error('Evaluation output must be a new .json file.')
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, JSON.stringify(report, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    console.log('Saved evaluation report: ' + path)
  }
  console.log(JSON.stringify({ mode: report.mode, summary }))
  process.exitCode = results.some((result) => {
    const item = cases.find((candidate) => candidate.id === result.id)!
    return item.identity === 'verified' && result.status !== 'passed'
  })
    ? 1
    : 0
}

main().catch(() => {
  // No raw exceptions, provider payloads, request headers, credentials or stacks.
  console.error(
    'Discovery evaluation could not complete. Check the options, private configuration and output path; use --help for usage.',
  )
  process.exitCode = 1
})
