import type { ItemListResponse } from '~~/shared/types/poe'
import { readLeagueCatalog } from '~~/server/utils/itemCatalog'
import { historyRateLimiter } from '~~/server/utils/rateLimit'
import { assertRateLimit, readLeagueParam } from '~~/server/utils/apiRequest'

/**
 * Names and icons of every item of a league over all recorded categories, for searches across categories.
 * Reads only the stored item catalog (never calls upstream); shares the per-client budget of /api/history.
 *
 * Query: league (required)
 */
export default defineEventHandler(async (event): Promise<ItemListResponse> => {
  assertRateLimit(event, historyRateLimiter)
  const q = getQuery(event)
  const league = readLeagueParam(q)
  return { league, items: await readLeagueCatalog(league) }
})
