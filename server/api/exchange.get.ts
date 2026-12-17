import { getExchangeProvider } from '~~/server/utils/providers'
import { recordSnapshotFromOverview } from '~~/server/utils/snapshotStore'
import { EXCHANGE_CACHE_MAX_AGE, EXCHANGE_TYPES, TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { resolveTradeEnabled } from '~~/server/utils/tradeConfig'
import { buildTrackedItemsOverview } from '~~/server/utils/tradeItemsOverview'
import type { ExchangeApiResponse, ExchangeType } from '~~/shared/types/poe'

function isExchangeType(value: unknown): value is ExchangeType {
  return typeof value === 'string' && (EXCHANGE_TYPES as string[]).includes(value)
}

/**
 * Proxies the exchange overview for a league+type from the configured provider
 * (NUXT_EXCHANGE_PROVIDER, default poe.ninja; see server/utils/providers).
 * - Cached per (provider,league,type) for 10 minutes (SWR enabled).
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

  const provider = getExchangeProvider()
  if (type === TRACKED_ITEMS_TYPE) {
    if (!resolveTradeEnabled()) {
      throw createError({ statusCode: 403, statusMessage: 'Trade integration is disabled' })
    }
    const data = await buildTrackedItemsOverview(league)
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
  const data = await provider.fetchExchange(league, type)
  // best-effort: snapshot ingestion must never break the live response
  try {
    await recordSnapshotFromOverview(league, type, data.lines, data.core.primary, data.core.rates)
  } catch (err) {
    console.error('[snapshot] failed to record exchange snapshot', err)
  }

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
  maxAge: EXCHANGE_CACHE_MAX_AGE,
  swr: true,
  name: 'poe2-exchange',
  getKey: (event) => {
    const q = getQuery(event)
    const league = typeof q.league === 'string' ? q.league : ''
    const type = typeof q.type === 'string' ? q.type : 'Currency'
    return `exchange:${getExchangeProvider().name}:${league}:${type}`
  }
})
