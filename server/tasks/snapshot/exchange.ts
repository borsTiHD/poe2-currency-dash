import { getExchangeProvider } from '~~/server/utils/providers'
import { fetchCurrentLeagueNames, pickPrimaryCurrentLeague } from '~~/server/utils/providers/poe2scout'
import { readSnapshots, recordSnapshotFromOverview, snapshotIntervalLabel } from '~~/server/utils/snapshotStore'
import { EXCHANGE_TYPES, TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import type { ExchangeType, SchedulerRunResult } from '~~/shared/types/poe'
import {
  EXCHANGE_SNAPSHOT_TASK,
  recordSchedulerRunSafely,
  summarizeSchedulerStatus
} from '~~/server/utils/schedulerDiagnostics'

/**
 * Nitro scheduled task: snapshots exchange rates into local storage.
 *
 * IMPORTANT (rate limit): upstream APIs allow only a few requests per window.
 * This task therefore snapshots a SMALL, configurable set of league/type pairs
 * per run. If NUXT_SNAPSHOT_LEAGUES is empty, the current league (resolved via
 * poe2scout `IsCurrent`, non-hardcore preferred) is used.
 *
 * Configure via runtimeConfig.snapshot (env):
 *   NUXT_SNAPSHOT_LEAGUES="Conquerors of Wraeclast"   (empty = current league)
 *   NUXT_SNAPSHOT_TYPES="Currency,Fragments"
 *   NUXT_SNAPSHOT_INTERVAL_MINUTES=60
 *   NUXT_SNAPSHOT_RETENTION_DAYS=125
 * Keep the product of leagues*types low (<= 2 per run is safe at hourly cadence).
 * Cadence is scheduled at runtime via NUXT_SNAPSHOT_INTERVAL_MINUTES (default 60).
 *
 * User-driven /api/exchange fetches also record snapshots (deduped to the
 * configured interval bucket), so active leagues get denser history without
 * extra upstream calls.
 */
export default defineTask({
  meta: {
    name: 'snapshot:exchange',
    description: 'Fetch current exchange rates from the configured provider and store a local snapshot for long-term history'
  },
  async run() {
    const startedAt = Date.now()
    try {
      const config = useRuntimeConfig()
      const leagues = await resolveLeagues(parseList(config.snapshot.leagues, []))
      const types = parseTypes(parseList(config.snapshot.types, ['Currency']))
      const provider = getExchangeProvider()
      const results: SchedulerRunResult[] = []

      for (const league of leagues) {
        for (const type of types) {
          const itemStartedAt = Date.now()
          try {
            const data = await provider.fetchExchange(league, type)
            await recordSnapshotFromOverview(league, type, data.lines, data.core.primary, data.core.rates)
            const all = await readSnapshots(league, type)
            results.push({ league, type, ok: true, points: all.length, durationMs: Date.now() - itemStartedAt })
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err)
            results.push({ league, type, ok: false, error: message, durationMs: Date.now() - itemStartedAt })
          }
        }
      }

      const finishedAt = Date.now()
      const interval = snapshotIntervalLabel()
      await recordSchedulerRunSafely({
        task: EXCHANGE_SNAPSHOT_TASK,
        startedAt,
        finishedAt,
        status: summarizeSchedulerStatus(results),
        details: { provider: provider.name, interval, leagues, types, results }
      })
      return { result: { ranAt: new Date(finishedAt).toISOString(), interval, provider: provider.name, leagues, results } }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      await recordSchedulerRunSafely({
        task: EXCHANGE_SNAPSHOT_TASK,
        startedAt,
        status: 'error',
        details: { error: message, results: [] }
      })
      throw err
    }
  }
})

async function resolveLeagues(configured: string[]): Promise<string[]> {
  if (configured.length) return configured
  try {
    const current = pickPrimaryCurrentLeague(await fetchCurrentLeagueNames())
    if (current) return [current]
  } catch (err) {
    console.error('[snapshot] failed to resolve current league, falling back to Standard', err)
  }
  return ['Standard']
}

function parseList(value: unknown, fallback: string[]): string[] {
  if (Array.isArray(value)) return value.map(String).map(s => s.trim()).filter(Boolean)
  if (typeof value === 'string') {
    const parts = value.split(',').map(s => s.trim()).filter(Boolean)
    return parts.length ? parts : fallback
  }
  return fallback
}

function parseTypes(values: string[]): ExchangeType[] {
  const allowed = new Set<string>(EXCHANGE_TYPES)
  const filtered = values.filter(v => allowed.has(v) && v !== TRACKED_ITEMS_TYPE) as ExchangeType[]
  return filtered.length ? filtered : ['Currency']
}
