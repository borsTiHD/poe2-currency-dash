import type { MarketApiResponse } from '~~/shared/types/poe'
import { isChangeRangeMode } from '~~/shared/types/constants'
import { buildMarketOverview } from '~~/server/utils/marketOverview'
import { historyRateLimiter } from '~~/server/utils/rateLimit'
import { resolveClientIp } from '~~/server/utils/trustProxy'
import { serverLog } from '~~/server/utils/serverLog'

const MAX_PARAM_LENGTH = 200

/**
 * Whole-market table of a league across all tracked categories, built from stored
 * snapshots and the item catalog only (never calls upstream). Shares the per-client
 * budget of /api/history.
 *
 * Query: league (required), range (1h|6h|24h|3d|7d|30d|90d|all, default 24h)
 */
export default defineEventHandler(async (event): Promise<MarketApiResponse> => {
  const limit = historyRateLimiter.hit(resolveClientIp(event))
  if (!limit.ok) {
    setResponseHeader(event, 'Retry-After', Math.max(1, Math.ceil(limit.retryAfterMs / 1000)))
    throw createError({ statusCode: 429, statusMessage: 'Too many history requests. Please slow down.' })
  }
  const q = getQuery(event)
  const league = typeof q.league === 'string' ? q.league : ''
  const range = typeof q.range === 'string' ? q.range : '24h'

  if (!league || league.length > MAX_PARAM_LENGTH) throw createError({ statusCode: 400, statusMessage: 'Missing or invalid league' })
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
