import { fetchExchangeOverview } from '~~/server/utils/poeNinja'
import { readSnapshots, recordSnapshotFromOverview, snapshotIntervalLabel } from '~~/server/utils/snapshotStore'
import { EXCHANGE_TYPES } from '~~/shared/types/constants'
import type { ExchangeType } from '~~/shared/types/poe'

/**
 * Nitro scheduled task: snapshots exchange rates into local storage.
 *
 * IMPORTANT (rate limit): poe.ninja allows ~12 requests / 5 minutes.
 * This task therefore snapshots a SMALL, configurable set of league/type pairs
 * per run. Default: "Standard" + "Currency" only (1 request/run).
 *
 * Configure via runtimeConfig.snapshot (env):
 *   NUXT_SNAPSHOT_LEAGUES="Standard,Hardcore"
 *   NUXT_SNAPSHOT_TYPES="Currency,Fragments"
 * Keep the product of leagues*types low (<= 2 per run is safe at 30-min cadence).
 *
 * User-driven /api/exchange fetches also record snapshots (deduped to 30-min
 * buckets), so active leagues get denser history without extra upstream calls.
 */
export default defineTask({
  meta: {
    name: 'snapshot:exchange',
    description: 'Fetch current exchange rates from poe.ninja and store a local snapshot for long-term history'
  },
  async run() {
    const config = useRuntimeConfig()
    const leagues = parseList(config.snapshot.leagues, ['Standard'])
    const types = parseTypes(parseList(config.snapshot.types, ['Currency']))

    const results: Array<{ league: string, type: string, ok: boolean, points?: number, error?: string }> = []

    for (const league of leagues) {
      for (const type of types) {
        try {
          const data = await fetchExchangeOverview(league, type)
          await recordSnapshotFromOverview(league, type, data.lines, data.core.primary)
          const all = await readSnapshots(league, type)
          results.push({ league, type, ok: true, points: all.length })
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          results.push({ league, type, ok: false, error: message })
        }
      }
    }

    return { result: { ranAt: new Date().toISOString(), interval: snapshotIntervalLabel(), results } }
  }
})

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
  const filtered = values.filter(v => allowed.has(v)) as ExchangeType[]
  return filtered.length ? filtered : ['Currency']
}
