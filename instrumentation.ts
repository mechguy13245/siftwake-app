export async function register() {
  if (
    process.env.NEXT_RUNTIME === 'nodejs' &&
    process.env.HELION_LOCAL === '1' &&
    !process.env.VERCEL &&
    !['inngest', 'off'].includes(process.env.HELION_SCHEDULER || '') &&
    process.env.NEXT_PHASE !== 'phase-production-build'
  ) {
    const host = globalThis as typeof globalThis & { helionInterval?: NodeJS.Timeout }
    if (host.helionInterval) return
    const run = async () => {
      try {
        const { tick } = await import('./lib/server/scheduler')
        await tick()
      } catch {
        console.error('Local maintenance could not finish. Check the Sources tab and database settings.')
      }
    }
    host.helionInterval = setInterval(run, 15 * 60 * 1000)
    host.helionInterval.unref()
    setTimeout(run, 5000).unref()
  }
}
