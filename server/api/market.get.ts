import type { MarketApiResponse } from '~~/shared/types/poe'
import { isChangeRangeMode } from '~~/shared/types/constants'
import { buildMarketOverview } from '~~/server/utils/marketOverview'
import { historyRateLimiter } from '~~/server/utils/rateLimit'
import { assertRateLimit, readLeagueParam } from '~~/server/utils/apiRequest'
import { serverLog } from '~~/server/utils/serverLog'

/**
 * Whole-market table of a league across all tracked categories, built from stored
 * snapshots and the item catalog only (never calls upstream). Shares the per-client
 * budget of /api/history.
 *
 * Query: league (required), range (1h|6h|24h|3d|7d|30d|90d|all, default 24h)
 */
export default defineEventHandler(async (event): Promise<MarketApiResponse> => {
  assertRateLimit(event, historyRateLimiter)
  const q = getQuery(event)
  const league = readLeagueParam(q)
  const range = typeof q.range === 'string' ? q.range : '24h'

  if (!isChangeRangeMode(range)) throw createError({ statusCode: 400, statusMessage: 'Invalid range' })

  const startedAt = Date.now()
  const response = await buildMarketOverview(league, range)
  serverLog.debug('[api] market', {
    league,
    range,
    items: response.items.length,
    categories: response.categories.filter(category => category.status === 'ok').length,
    durationMs: Date.now() - startedAt
  })
  return response
})
