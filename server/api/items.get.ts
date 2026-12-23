import type { ItemListResponse } from '~~/shared/types/poe'
import { readLeagueCatalog } from '~~/server/utils/itemCatalog'
import { historyRateLimiter } from '~~/server/utils/rateLimit'
import { resolveClientIp } from '~~/server/utils/trustProxy'

const MAX_PARAM_LENGTH = 200

/**
 * Names and icons of every item of a league over all recorded categories, for searches across categories.
 * Reads only the stored item catalog (never calls upstream); shares the per-client budget of /api/history.
 *
 * Query: league (required)
 */
export default defineEventHandler(async (event): Promise<ItemListResponse> => {
  const limit = historyRateLimiter.hit(resolveClientIp(event))
  if (!limit.ok) {
    setResponseHeader(event, 'Retry-After', Math.max(1, Math.ceil(limit.retryAfterMs / 1000)))
    throw createError({ statusCode: 429, statusMessage: 'Too many history requests. Please slow down.' })
  }
  const q = getQuery(event)
  const league = typeof q.league === 'string' ? q.league : ''
  if (!league || league.length > MAX_PARAM_LENGTH) throw createError({ statusCode: 400, statusMessage: 'Missing or invalid league' })
  return { league, items: await readLeagueCatalog(league) }
})
