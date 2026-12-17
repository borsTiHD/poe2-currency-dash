import { TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import type { ExchangeType, SchedulerRunResult, TrackedItemProfile } from '~~/shared/types/poe'
import { fetchCurrentLeagueNames, pickPrimaryCurrentLeague } from '~~/server/utils/providers/poe2scout'
import { appendSnapshot } from '~~/server/utils/snapshotStore'
import { isTimestampInCurrentInterval } from '~~/server/utils/schedulerStartup'
import { loadTrackedItemsConfig, resolveTradeEnabled, resolveTradeItemIntervalMinutes } from '~~/server/utils/tradeConfig'
import { getTradePriceEstimate, TradeRateLimitError } from '~~/server/utils/tradeApi'
import { readTradeCurrencyContext, type TradeCurrencyContext } from '~~/server/utils/tradeRates'
import { readTrackedItemQuotes, upsertTrackedItemQuote } from '~~/server/utils/tradeItemQuotes'
import {
  TRADE_SNAPSHOT_TASK,
  recordSchedulerRunSafely,
  summarizeSchedulerStatus
} from '~~/server/utils/schedulerDiagnostics'
import {
  enqueueSchedulerRetry,
  pruneExpiredSchedulerRetries,
  readDueSchedulerRetries,
  removeSchedulerRetry,
  rescheduleSchedulerRetry
} from '~~/server/utils/schedulerRetryQueue'

function resolveCycleDeadline(startedAt: number, intervalMinutes: number): number {
  const intervalMs = intervalMinutes * 60 * 1000
  return Math.floor(startedAt / intervalMs) * intervalMs + intervalMs
}

async function executeTradeProfile(
  league: string,
  profile: TrackedItemProfile,
  currencyContext: TradeCurrencyContext
): Promise<{ ok: boolean, rateLimited: boolean, result: SchedulerRunResult, error?: unknown }> {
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
      return {
        ok: false,
        rateLimited: false,
        result: {
          league,
          profileId: profile.id,
          ok: false,
          error: 'No matching listings found',
          durationMs: Date.now() - itemStartedAt
        }
      }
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
    return {
      ok: true,
      rateLimited: false,
      result: {
        league,
        profileId: profile.id,
        ok: true,
        price: estimate.medianPrimary,
        sampleCount: estimate.sampleCount,
        totalMatches: estimate.totalMatches,
        durationMs: Date.now() - itemStartedAt
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return {
      ok: false,
      rateLimited: err instanceof TradeRateLimitError,
      result: {
        league,
        profileId: profile.id,
        ok: false,
        error: message,
        durationMs: Date.now() - itemStartedAt
      },
      error: err
    }
  }
}

async function appendTrackedSnapshot(league: string, currencyContext: TradeCurrencyContext, items: TrackedItemProfile[]): Promise<void> {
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

async function clearQueuedRetry(league: string, profileId: string): Promise<void> {
  try {
    await removeSchedulerRetry(TRADE_SNAPSHOT_TASK, league, profileId)
  } catch (err) {
    console.warn('[trade] failed to clear retry queue entry', err)
  }
}

async function runRegular(startedAt: number, options: { startup?: boolean } = {}) {
  if (!resolveTradeEnabled()) {
    const skipped = 'trade disabled'
    await recordSchedulerRunSafely({
      task: TRADE_SNAPSHOT_TASK,
      startedAt,
      status: 'skipped',
      details: { skipped, results: [] }
    })
    return { result: { ranAt: new Date().toISOString(), skipped, results: [] } }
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
    return { result: { ranAt: new Date().toISOString(), configPath, skipped, results: [] } }
  }
  const leagues = await resolveLeagues(parseList(config.snapshot.leagues))
  const intervalMinutes = resolveTradeItemIntervalMinutes()
  const expiresAt = resolveCycleDeadline(startedAt, intervalMinutes)
  const results: SchedulerRunResult[] = []
  let rateLimitedSeen = false
  try {
    await pruneExpiredSchedulerRetries(TRADE_SNAPSHOT_TASK, startedAt)
  } catch (err) {
    console.warn('[trade] failed to prune expired retry queue entries', err)
  }

  const targets = new Map<string, TrackedItemProfile[]>()
  for (const league of leagues) {
    if (!options.startup) {
      targets.set(league, items)
      continue
    }
    const quotes = await readTrackedItemQuotes(league)
    const pending = items.filter(profile => (
      !isTimestampInCurrentInterval(quotes.get(profile.id)?.updatedAt, startedAt, intervalMinutes)
    ))
    if (pending.length) targets.set(league, pending)
  }
  if (options.startup && !targets.size) {
    return {
      result: {
        ranAt: new Date().toISOString(),
        skipped: 'tracked item quotes already present for current interval',
        configPath,
        leagues,
        results: []
      }
    }
  }
  if (options.startup) {
    const pendingCount = Array.from(targets.values()).reduce((sum, pending) => sum + pending.length, 0)
    console.info(`[trade] startup catch-up fetching ${pendingCount} profile(s) without current quote data`)
  }

  for (const [league, pendingProfiles] of targets) {
    const currencyContext = await readTradeCurrencyContext(league, { ensure: true })
    let leagueRateLimited = false
    for (const profile of pendingProfiles) {
      if (leagueRateLimited) break
      const outcome = await executeTradeProfile(league, profile, currencyContext)
      if (outcome.rateLimited) leagueRateLimited = true
      if (outcome.ok) {
        await clearQueuedRetry(league, profile.id)
        results.push(outcome.result)
        continue
      }
      let queueResult: Awaited<ReturnType<typeof enqueueSchedulerRetry>> | null = null
      try {
        queueResult = await enqueueSchedulerRetry({
          task: TRADE_SNAPSHOT_TASK,
          league,
          queryKey: profile.id,
          error: outcome.error,
          errorMessage: outcome.result.error ?? 'Unknown error',
          expiresAt
        })
      } catch (err) {
        console.warn('[trade] failed to enqueue failed profile for retry', err)
      }
      results.push({
        ...outcome.result,
        attempts: queueResult?.attempts,
        queued: queueResult?.queued ?? false,
        nextRetryAt: queueResult?.nextRetryAt ?? undefined
      })
    }
    if (leagueRateLimited) rateLimitedSeen = true
    await appendTrackedSnapshot(league, currencyContext, items)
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
}

async function runRetryQueue(startedAt: number) {
  if (!resolveTradeEnabled()) {
    return { result: { ranAt: new Date().toISOString(), skipped: 'trade disabled', results: [] as SchedulerRunResult[] } }
  }
  const { path: configPath, items } = await loadTrackedItemsConfig()
  const profileById = new Map(items.map(item => [item.id, item]))
  const due = await readDueSchedulerRetries(TRADE_SNAPSHOT_TASK, Date.now())
  if (!due.length) {
    return { result: { ranAt: new Date().toISOString(), configPath, retried: 0, results: [] as SchedulerRunResult[] } }
  }
  const results: SchedulerRunResult[] = []
  const contexts = new Map<string, TradeCurrencyContext>()
  const leaguesWithSuccess = new Set<string>()
  let rateLimitedSeen = false

  for (const item of due) {
    const profile = profileById.get(item.queryKey)
    if (!profile) {
      await clearQueuedRetry(item.league, item.queryKey)
      continue
    }
    let context = contexts.get(item.league)
    if (!context) {
      context = await readTradeCurrencyContext(item.league, { ensure: true })
      contexts.set(item.league, context)
    }
    const outcome = await executeTradeProfile(item.league, profile, context)
    if (outcome.rateLimited) rateLimitedSeen = true
    if (outcome.ok) {
      await clearQueuedRetry(item.league, item.queryKey)
      leaguesWithSuccess.add(item.league)
      results.push({
        ...outcome.result,
        retried: true,
        attempts: item.attempts + 1,
        queued: false
      })
      continue
    }
    let rescheduled: Awaited<ReturnType<typeof rescheduleSchedulerRetry>> | null = null
    try {
      rescheduled = await rescheduleSchedulerRetry(item, outcome.error, outcome.result.error ?? 'Unknown error')
    } catch (err) {
      console.warn('[trade] failed to reschedule retry queue entry', err)
    }
    results.push({
      ...outcome.result,
      retried: true,
      attempts: rescheduled?.attempts ?? item.attempts + 1,
      queued: rescheduled?.queued ?? false,
      nextRetryAt: rescheduled?.nextRetryAt ?? undefined
    })
  }

  for (const league of leaguesWithSuccess) {
    const context = contexts.get(league)
    if (context) await appendTrackedSnapshot(league, context, items)
  }

  if (!results.length) {
    return { result: { ranAt: new Date().toISOString(), configPath, retried: 0, results } }
  }
  const finishedAt = Date.now()
  await recordSchedulerRunSafely({
    task: TRADE_SNAPSHOT_TASK,
    startedAt,
    finishedAt,
    status: summarizeSchedulerStatus(results),
    details: { configPath, rateLimited: rateLimitedSeen, retryRun: true, results }
  })
  return { result: { ranAt: new Date(finishedAt).toISOString(), configPath, retried: results.length, results } }
}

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

interface TradeTaskResult {
  ranAt: string
  skipped?: string
  configPath?: string
  leagues?: string[]
  retried?: number
  results: SchedulerRunResult[]
}

export default defineTask<TradeTaskResult>({
  meta: {
    name: 'snapshot:trade-items',
    description: 'Fetch estimated prices for configured tracked items from the GGG trade API and store tracked-item snapshots/quotes'
  },
  async run(event): Promise<{ result: TradeTaskResult }> {
    const startedAt = Date.now()
    if (event.payload?.retry === true) {
      try {
        return await runRetryQueue(startedAt)
      } catch (err) {
        console.error('[trade] tracked items retry task failed', err)
        throw err
      }
    }
    try {
      return await runRegular(startedAt, { startup: event.payload?.startup === true })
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
