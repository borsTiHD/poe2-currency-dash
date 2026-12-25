import { getExchangeProvider } from '~~/server/utils/providers'
import { recordSnapshotFromOverview } from '~~/server/utils/snapshotStore'
import { EXCHANGE_TYPES, TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { resolveCacheLimits } from '~~/server/utils/limits'
import { resolveTradeEnabled } from '~~/server/utils/tradeConfig'
import { buildTrackedItemsOverview } from '~~/server/utils/tradeItemsOverview'
import type { ExchangeApiResponse, ExchangeType } from '~~/shared/types/poe'
import { serverLog } from '~~/server/utils/serverLog'
import { assertKnownLeague } from '~~/server/utils/leagues'
import { isRecordedPair } from '~~/server/utils/recording'
import { incCounter } from '~~/server/utils/metrics'
import { loadGggOverview } from '~~/server/utils/gggOverview'
import { EXCHANGE_CACHE_NAME, exchangeCacheKey } from '~~/server/utils/exchangeCache'

function isExchangeType(value: unknown): value is ExchangeType {
  return typeof value === 'string' && (EXCHANGE_TYPES as string[]).includes(value)
}

/**
 * Exchange overview for a league+type. Recorded exchange categories are calculated from the stored
 * GGG Currency Exchange hours (server/utils/gggOverview.ts, no upstream call); everything else is proxied
 * from the configured provider (POE2_EXCHANGE_PROVIDER, default poe.ninja; see server/utils/providers).
 * - Cached per (provider,league,type) for POE2_CACHE_EXCHANGE_MINUTES (default 10, SWR enabled).
 * - All upstream calls go through the per-host rate limiter in upstreamFetch.ts.
 * - Clients MUST use this route (never hit upstream APIs directly) so the cache
 *   and rate limit are effective across all users/tabs.
 * - On a real upstream fetch (cache miss/revalidate) we also persist a local
 *   snapshot, so user-driven browsing contributes to shared history without
 *   extra upstream calls.
 */
export default defineCachedEventHandler(async (event): Promise<ExchangeApiResponse> => {
  const query = getQuery(event)
  const league = typeof query.league === 'string' ? query.league : ''
  const type = typeof query.type === 'string' ? query.type : 'Currency'

  if (!league) {
    throw createError({ statusCode: 400, statusMessage: 'Missing required query parameter: league' })
  }
  if (!isExchangeType(type)) {
    throw createError({ statusCode: 400, statusMessage: `Invalid type. Allowed: ${EXCHANGE_TYPES.join(', ')}` })
  }
  await assertKnownLeague(league)

  const provider = getExchangeProvider()
  const startedAt = Date.now()
  serverLog.debug('[api] exchange handler executed (cache miss or stale revalidation)', {
    provider: provider.name,
    league,
    type
  })
  if (type === TRACKED_ITEMS_TYPE) {
    if (!resolveTradeEnabled()) {
      throw createError({ statusCode: 403, statusMessage: 'Trade integration is disabled' })
    }
    const data = await buildTrackedItemsOverview(league)
    serverLog.debug('[api] exchange served local tracked items overview', {
      league,
      lines: data.lines.length,
      durationMs: Date.now() - startedAt
    })
    return {
      league,
      type,
      fetchedAt: Date.now(),
      source: 'cache',
      provider: provider.name,
      sparklineWindowHours: data.sparklineWindowHours,
      core: data.core,
      lines: data.lines,
      items: data.items
    }
  }
  const ggg = await loadGggOverview(league, type).catch((err) => {
    serverLog.warn('[api] GGG prices failed, asking the provider', err)
    return null
  })
  if (ggg) {
    return {
      league,
      type,
      fetchedAt: Date.now(),
      source: 'live',
      provider: provider.name,
      priceSource: 'ggg',
      pricesUntil: ggg.pricesUntil,
      sparklineWindowHours: ggg.sparklineWindowHours,
      core: ggg.core,
      lines: ggg.lines,
      items: ggg.items
    }
  }
  const data = await provider.fetchExchange(league, type)
  incCounter('poe2_dash_exchange_upstream_fetches_total')
  // best-effort: snapshot ingestion must never break the live response; only recorded league/category pairs get history
  try {
    if (await isRecordedPair(league, type)) {
      await recordSnapshotFromOverview(league, type, data.lines, data.core.primary, data.core.rates, data.items)
    }
  } catch (err) {
    serverLog.error('[snapshot] failed to record exchange snapshot', err)
  }
  serverLog.debug('[api] exchange fetched upstream overview', {
    provider: provider.name,
    league,
    type,
    lines: data.lines.length,
    durationMs: Date.now() - startedAt
  })

  return {
    league,
    type,
    fetchedAt: Date.now(),
    source: 'live',
    provider: provider.name,
    sparklineWindowHours: data.sparklineWindowHours,
    core: data.core,
    lines: data.lines,
    items: data.items
  }
}, {
  maxAge: resolveCacheLimits().exchangeSeconds,
  swr: true,
  name: EXCHANGE_CACHE_NAME,
  getKey: (event) => {
    const q = getQuery(event)
    const league = typeof q.league === 'string' ? q.league : ''
    const type = typeof q.type === 'string' ? q.type : 'Currency'
    return exchangeCacheKey(league, type)
  }
})
