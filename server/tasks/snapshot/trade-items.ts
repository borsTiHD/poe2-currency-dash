import { NO_TRADE_LISTINGS_ERROR, TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { resolveScheduledLeagues } from '~~/server/utils/leagues'
import type { ExchangeType, SchedulerRunResult, TrackedItemProfile } from '~~/shared/types/poe'
import { appendSnapshot, recordItemCatalog } from '~~/server/utils/snapshotStore'
import type { CatalogLine } from '~~/server/utils/itemCatalog'
import { TRACKED_ITEM_CATEGORY, trackedItemDisplayName } from '~~/server/utils/tradeItemsOverview'
import { isTimestampInCurrentInterval } from '~~/server/utils/schedulerStartup'
import {
  loadTrackedItemsConfig,
  resolveTradeEnabled,
  resolveTradeItemIntervalMinutes,
  resolveTradeMinListingAgeSeconds,
  resolveTradePriceMethod,
  resolveTradePriceSampleSize
} from '~~/server/utils/tradeConfig'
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
import { serverLog } from '~~/server/utils/serverLog'
import { invalidateExchangeCache } from '~~/server/utils/exchangeCache'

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
    instantBuyout: profile.instantBuyout,
    onlineOnly: profile.onlineOnly
  }
  try {
    const estimate = await getTradePriceEstimate(
      league,
      profileParams,
      currencyContext.currencyValues,
      { maxListings: resolveTradePriceSampleSize(), method: resolveTradePriceMethod(), minListingAgeMs: resolveTradeMinListingAgeSeconds() * 1000, maxWaitMs: 30_000 }
    )
    if (!estimate) {
      serverLog.warn(`[trade] no matching listings for ${profile.id} in ${league}`, { durationMs: Date.now() - itemStartedAt })
      return {
        ok: false,
        rateLimited: false,
        result: {
          league,
          profileId: profile.id,
          ok: false,
          error: NO_TRADE_LISTINGS_ERROR,
          durationMs: Date.now() - itemStartedAt
        }
      }
    }
    await upsertTrackedItemQuote({
      league,
      profileId: profile.id,
      updatedAt: estimate.fetchedAt,
      price: estimate.estimatePrimary,
      listingCount: estimate.totalMatches,
      sampleCount: estimate.sampleCount,
      totalMatches: estimate.totalMatches,
      icon: estimate.icon
    })
    const durationMs = Date.now() - itemStartedAt
    serverLog.debug(`[trade] fetched quote for ${profile.id} in ${league}`, {
      price: estimate.estimatePrimary,
      sampleCount: estimate.sampleCount,
      totalMatches: estimate.totalMatches,
      durationMs
    })
    return {
      ok: true,
      rateLimited: false,
      result: {
        league,
        profileId: profile.id,
        ok: true,
        price: estimate.estimatePrimary,
        sampleCount: estimate.sampleCount,
        totalMatches: estimate.totalMatches,
        durationMs
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    serverLog.warn(`[trade] quote fetch failed for ${profile.id} in ${league}`, {
      error: message,
      rateLimited: err instanceof TradeRateLimitError,
      durationMs: Date.now() - itemStartedAt
    })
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
  const listings: Record<string, number> = {}
  const catalog: CatalogLine[] = []
  let quoteCount = 0
  for (const profile of items) {
    const quote = quotes.get(profile.id)
    if (!quote || !Number.isFinite(quote.price) || quote.price <= 0) continue
    rates[profile.id] = quote.price
    const listingCount = quote.listingCount ?? quote.totalMatches
    if (typeof listingCount === 'number' && Number.isFinite(listingCount) && listingCount > 0) listings[profile.id] = listingCount
    catalog.push({
      id: profile.id,
      name: trackedItemDisplayName(profile),
      image: quote.icon ?? undefined,
      category: TRACKED_ITEM_CATEGORY,
      baseType: profile.baseType,
      listingCount: listingCount ?? undefined
    })
    quoteCount++
  }
  if (quoteCount > 0) {
    await appendSnapshot({
      t: Date.now(),
      league,
      type: TRACKED_ITEMS_TYPE as ExchangeType,
      rates,
      ...(Object.keys(listings).length ? { volumes: listings } : {})
    })
    await recordItemCatalog(league, TRACKED_ITEMS_TYPE as ExchangeType, catalog)
    serverLog.debug(`[trade] stored tracked items snapshot for ${league}`, { quotes: quoteCount })
  }
  await invalidateExchangeCache(league, TRACKED_ITEMS_TYPE)
}

async function clearQueuedRetry(league: string, profileId: string): Promise<void> {
  try {
    await removeSchedulerRetry(TRADE_SNAPSHOT_TASK, league, profileId)
  } catch (err) {
    serverLog.warn('[trade] failed to clear retry queue entry', err)
  }
}

/** Fetches one profile; a failed one goes into the retry queue until `expiresAt`. */
async function fetchProfileOrQueueRetry(
  league: string,
  profile: TrackedItemProfile,
  currencyContext: TradeCurrencyContext,
  expiresAt: number
): Promise<{ result: SchedulerRunResult, rateLimited: boolean }> {
  const outcome = await executeTradeProfile(league, profile, currencyContext)
  if (outcome.ok) {
    await clearQueuedRetry(league, profile.id)
    return { result: outcome.result, rateLimited: false }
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
    serverLog.warn('[trade] failed to enqueue failed profile for retry', err)
  }
  return {
    result: {
      ...outcome.result,
      attempts: queueResult?.attempts,
      queued: queueResult?.queued ?? false,
      nextRetryAt: queueResult?.nextRetryAt ?? undefined
    },
    rateLimited: outcome.rateLimited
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
  const leagues = (await resolveScheduledLeagues('[trade]')).leagues
  const intervalMinutes = resolveTradeItemIntervalMinutes()
  const expiresAt = resolveCycleDeadline(startedAt, intervalMinutes)
  const results: SchedulerRunResult[] = []
  let rateLimitedSeen = false
  try {
    await pruneExpiredSchedulerRetries(TRADE_SNAPSHOT_TASK, startedAt)
  } catch (err) {
    serverLog.warn('[trade] failed to prune expired retry queue entries', err)
  }

  const targets = new Map<string, TrackedItemProfile[]>()
  const freshResults: SchedulerRunResult[] = []
  for (const league of leagues) {
    if (!options.startup) {
      targets.set(league, items)
      continue
    }
    const quotes = await readTrackedItemQuotes(league)
    const pending: TrackedItemProfile[] = []
    for (const profile of items) {
      const quote = quotes.get(profile.id)
      if (isTimestampInCurrentInterval(quote?.updatedAt, startedAt, intervalMinutes)) {
        freshResults.push({
          league,
          profileId: profile.id,
          ok: true,
          price: quote?.price,
          sampleCount: quote?.sampleCount,
          totalMatches: quote?.totalMatches,
          fresh: true
        })
        continue
      }
      pending.push(profile)
    }
    if (pending.length) targets.set(league, pending)
  }
  if (options.startup && !targets.size) {
    const finishedAt = Date.now()
    const skipped = 'tracked item quotes already present for current interval'
    await recordSchedulerRunSafely({
      task: TRADE_SNAPSHOT_TASK,
      startedAt,
      finishedAt,
      status: 'skipped',
      details: { configPath, leagues, skipped, results: freshResults }
    })
    serverLog.info('[trade] startup check skipped: quotes already present for current interval', {
      leagues,
      intervalMinutes,
      items: items.length
    })
    return {
      result: {
        ranAt: new Date(finishedAt).toISOString(),
        skipped,
        configPath,
        leagues,
        results: freshResults
      }
    }
  }
  if (options.startup) {
    const pendingCount = Array.from(targets.values()).reduce((sum, pending) => sum + pending.length, 0)
    serverLog.info(`[trade] startup catch-up fetching ${pendingCount} profile(s) without current quote data`, {
      leagues: Array.from(targets.keys()),
      intervalMinutes
    })
  } else {
    serverLog.debug('[trade] tracked items run started', {
      configPath,
      leagues,
      items: items.length,
      intervalMinutes
    })
  }

  for (const [league, pendingProfiles] of targets) {
    const currencyContext = await readTradeCurrencyContext(league, { ensure: true })
    let leagueRateLimited = false
    for (const profile of pendingProfiles) {
      if (leagueRateLimited) break
      const { result, rateLimited } = await fetchProfileOrQueueRetry(league, profile, currencyContext, expiresAt)
      if (rateLimited) leagueRateLimited = true
      results.push(result)
    }
    if (leagueRateLimited) rateLimitedSeen = true
    await appendTrackedSnapshot(league, currencyContext, items)
  }

  const finishedAt = Date.now()
  const reportedResults = options.startup ? [...freshResults, ...results] : results
  const status = summarizeSchedulerStatus(reportedResults)
  await recordSchedulerRunSafely({
    task: TRADE_SNAPSHOT_TASK,
    startedAt,
    finishedAt,
    status,
    intervalMinutes,
    details: { configPath, leagues, rateLimited: rateLimitedSeen, results: reportedResults }
  })
  serverLog.info(`[trade] tracked items run finished (${status})`, {
    durationMs: finishedAt - startedAt,
    rateLimited: rateLimitedSeen,
    results: reportedResults.map(result => ({
      league: result.league,
      profileId: result.profileId,
      ok: result.ok,
      price: result.price,
      sampleCount: result.sampleCount,
      durationMs: result.durationMs,
      queued: result.queued,
      error: result.error
    }))
  })
  return {
    result: {
      ranAt: new Date(finishedAt).toISOString(),
      configPath,
      leagues,
      results: reportedResults
    }
  }
}

/** Fetches only the given profiles, outside the interval (items added or changed in the admin area). */
async function runProfiles(startedAt: number, profileIds: string[]) {
  const { path: configPath, items } = await loadTrackedItemsConfig()
  const profiles = items.filter(item => profileIds.includes(item.id))
  if (!resolveTradeEnabled() || !profiles.length) {
    return { result: { ranAt: new Date().toISOString(), configPath, skipped: 'nothing to refresh', results: [] as SchedulerRunResult[] } }
  }
  const leagues = (await resolveScheduledLeagues('[trade]')).leagues
  const intervalMinutes = resolveTradeItemIntervalMinutes()
  const expiresAt = resolveCycleDeadline(startedAt, intervalMinutes)
  const results: SchedulerRunResult[] = []
  let rateLimitedSeen = false
  for (const league of leagues) {
    const currencyContext = await readTradeCurrencyContext(league, { ensure: true })
    let stored = false
    // No stop after a rate limit: the trade client refuses further requests by itself, so all of them get queued.
    for (const profile of profiles) {
      // Failed attempts of the previous search do not count for the new one.
      await clearQueuedRetry(league, profile.id)
      const { result, rateLimited } = await fetchProfileOrQueueRetry(league, profile, currencyContext, expiresAt)
      if (rateLimited) rateLimitedSeen = true
      if (result.ok) stored = true
      results.push(result)
    }
    if (stored) await appendTrackedSnapshot(league, currencyContext, items)
  }

  const finishedAt = Date.now()
  const status = summarizeSchedulerStatus(results)
  await recordSchedulerRunSafely({
    task: TRADE_SNAPSHOT_TASK,
    startedAt,
    finishedAt,
    status,
    intervalMinutes,
    details: { configPath, leagues, rateLimited: rateLimitedSeen, refreshRun: true, results }
  })
  serverLog.info(`[trade] changed tracked items fetched (${status})`, {
    durationMs: finishedAt - startedAt,
    results: results.map(({ league, profileId, ok, price, queued, error }) => ({ league, profileId, ok, price, queued, error }))
  })
  return { result: { ranAt: new Date(finishedAt).toISOString(), configPath, leagues, results } }
}

async function runRetryQueue(startedAt: number) {
  if (!resolveTradeEnabled()) {
    return { result: { ranAt: new Date().toISOString(), skipped: 'trade disabled', results: [] as SchedulerRunResult[] } }
  }
  const { path: configPath, items } = await loadTrackedItemsConfig()
  const profileById = new Map(items.map(item => [item.id, item]))
  const due = await readDueSchedulerRetries(TRADE_SNAPSHOT_TASK, Date.now())
  if (!due.length) {
    serverLog.debug('[trade] tracked items retry queue empty')
    return { result: { ranAt: new Date().toISOString(), configPath, retried: 0, results: [] as SchedulerRunResult[] } }
  }
  const results: SchedulerRunResult[] = []
  const contexts = new Map<string, TradeCurrencyContext>()
  const leaguesWithSuccess = new Set<string>()
  let rateLimitedSeen = false
  serverLog.info(`[trade] processing ${due.length} queued tracked item retry(s)`, {
    items: due.map(item => ({ league: item.league, profileId: item.queryKey, attempts: item.attempts }))
  })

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
      serverLog.warn('[trade] failed to reschedule retry queue entry', err)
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
  const status = summarizeSchedulerStatus(results)
  await recordSchedulerRunSafely({
    task: TRADE_SNAPSHOT_TASK,
    startedAt,
    finishedAt,
    status,
    intervalMinutes: resolveTradeItemIntervalMinutes(),
    details: { configPath, rateLimited: rateLimitedSeen, retryRun: true, results }
  })
  serverLog.info(`[trade] tracked items retry run finished (${status})`, {
    durationMs: finishedAt - startedAt,
    retried: results.length,
    results: results.map(result => ({
      league: result.league,
      profileId: result.profileId,
      ok: result.ok,
      attempts: result.attempts,
      queued: result.queued,
      nextRetryAt: result.nextRetryAt,
      error: result.error
    }))
  })
  return { result: { ranAt: new Date(finishedAt).toISOString(), configPath, retried: results.length, results } }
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
        serverLog.error('[trade] tracked items retry task failed', err)
        throw err
      }
    }
    try {
      if (Array.isArray(event.payload?.profileIds)) {
        return await runProfiles(startedAt, event.payload.profileIds.map(String))
      }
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
