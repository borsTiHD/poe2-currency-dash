import { TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import type { ExchangeType, SchedulerRunResult } from '~~/shared/types/poe'
import { fetchCurrentLeagueNames, pickPrimaryCurrentLeague } from '~~/server/utils/providers/poe2scout'
import { appendSnapshot } from '~~/server/utils/snapshotStore'
import { loadTrackedItemsConfig, resolveTradeEnabled } from '~~/server/utils/tradeConfig'
import { getTradePriceEstimate, TradeRateLimitError } from '~~/server/utils/tradeApi'
import { readTradeCurrencyContext } from '~~/server/utils/tradeRates'
import { readTrackedItemQuotes, upsertTrackedItemQuote } from '~~/server/utils/tradeItemQuotes'
import {
  TRADE_SNAPSHOT_TASK,
  recordSchedulerRunSafely,
  summarizeSchedulerStatus
} from '~~/server/utils/schedulerDiagnostics'

function parseList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).map(s => s.trim()).filter(Boolean)
  if (typeof value === 'string') return value.split(',').map(s => s.trim()).filter(Boolean)
  return []
}

async function resolveLeagues(configured: string[]): Promise<string[]> {
  if (configured.length) return configured
  try {
    const current = pickPrimaryCurrentLeague(await fetchCurrentLeagueNames())
    if (current) return [current]
  } catch (err) {
    console.error('[trade] failed to resolve current league, falling back to Standard', err)
  }
  return ['Standard']
}

export default defineTask({
  meta: {
    name: 'snapshot:trade-items',
    description: 'Fetch estimated prices for configured tracked items from the GGG trade API and store tracked-item snapshots/quotes'
  },
  async run(): Promise<{
    result: {
      ranAt: string
      skipped?: string
      configPath?: string
      leagues?: string[]
      results?: SchedulerRunResult[]
    }
  }> {
    const startedAt = Date.now()
    try {
      if (!resolveTradeEnabled()) {
        const skipped = 'trade disabled'
        await recordSchedulerRunSafely({
          task: TRADE_SNAPSHOT_TASK,
          startedAt,
          status: 'skipped',
          details: { skipped, results: [] }
        })
        return { result: { ranAt: new Date().toISOString(), skipped } }
      }
      const config = useRuntimeConfig()
      const { path: configPath, items } = await loadTrackedItemsConfig()
      if (!items.length) {
        const skipped = 'no enabled items configured'
        await recordSchedulerRunSafely({
          task: TRADE_SNAPSHOT_TASK,
          startedAt,
          status: 'skipped',
          details: { configPath, skipped, results: [] }
        })
        return { result: { ranAt: new Date().toISOString(), configPath, skipped } }
      }
      const leagues = await resolveLeagues(parseList(config.snapshot.leagues))
      const results: SchedulerRunResult[] = []
      let rateLimitedSeen = false

      for (const league of leagues) {
        const currencyContext = await readTradeCurrencyContext(league, { ensure: true })
        let rateLimited = false
        for (const profile of items) {
          if (rateLimited) break
          const itemStartedAt = Date.now()
          const profileParams = {
            baseType: profile.baseType,
            name: profile.name,
            rarity: profile.rarity,
            minItemLevel: profile.minItemLevel,
            maxItemLevel: profile.maxItemLevel,
            minQuality: profile.minQuality,
            corrupted: profile.corrupted,
            onlineOnly: profile.onlineOnly
          }
          try {
            const estimate = await getTradePriceEstimate(
              league,
              profileParams,
              currencyContext.currencyValues,
              { maxListings: 10, maxWaitMs: 30_000 }
            )
            if (!estimate) {
              results.push({
                league,
                profileId: profile.id,
                ok: false,
                error: 'No matching listings found',
                durationMs: Date.now() - itemStartedAt
              })
              continue
            }
            await upsertTrackedItemQuote({
              league,
              profileId: profile.id,
              updatedAt: estimate.fetchedAt,
              price: estimate.medianPrimary,
              listingCount: estimate.totalMatches,
              sampleCount: estimate.sampleCount,
              totalMatches: estimate.totalMatches
            })
            results.push({
              league,
              profileId: profile.id,
              ok: true,
              price: estimate.medianPrimary,
              sampleCount: estimate.sampleCount,
              totalMatches: estimate.totalMatches,
              durationMs: Date.now() - itemStartedAt
            })
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err)
            results.push({
              league,
              profileId: profile.id,
              ok: false,
              error: message,
              durationMs: Date.now() - itemStartedAt
            })
            if (err instanceof TradeRateLimitError) rateLimited = true
          }
        }
        if (rateLimited) rateLimitedSeen = true

        const quotes = await readTrackedItemQuotes(league)
        const rates: Record<string, number> = { ...currencyContext.typicalPrimaryValues }
        let quoteCount = 0
        for (const profile of items) {
          const quote = quotes.get(profile.id)
          if (!quote || !Number.isFinite(quote.price) || quote.price <= 0) continue
          rates[profile.id] = quote.price
          quoteCount++
        }
        if (quoteCount > 0) {
          await appendSnapshot({
            t: Date.now(),
            league,
            type: TRACKED_ITEMS_TYPE as ExchangeType,
            rates
          })
        }
      }

      const finishedAt = Date.now()
      await recordSchedulerRunSafely({
        task: TRADE_SNAPSHOT_TASK,
        startedAt,
        finishedAt,
        status: summarizeSchedulerStatus(results),
        details: { configPath, leagues, rateLimited: rateLimitedSeen, results }
      })
      return {
        result: {
          ranAt: new Date(finishedAt).toISOString(),
          configPath,
          leagues,
          results
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      await recordSchedulerRunSafely({
        task: TRADE_SNAPSHOT_TASK,
        startedAt,
        status: 'error',
        details: { error: message, results: [] }
      })
      throw err
    }
  }
})
