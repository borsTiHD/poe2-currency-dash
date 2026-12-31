import type { GggItemExchangeResponse } from '~~/shared/types/poe'
import { isRangeMode, isExchangeType } from '~~/shared/types/constants'
import { readGggItemExchange } from '~~/server/utils/gggItemExchange'
import { assertKnownLeague } from '~~/server/utils/leagues'
import { historyRateLimiter } from '~~/server/utils/rateLimit'
import { assertRateLimit, MAX_PARAM_LENGTH, readLeagueParam } from '~~/server/utils/apiRequest'

/**
 * Recorded GGG Currency Exchange trades of one item (traded volume over time and the partners it was
 * traded against). Reads only stored data, never calls upstream; shares the per-client budget of /api/history.
 *
 * Query: league, type (default Currency), id, range (24h|3d|7d|30d|90d|all, default 7d)
 */
export default defineEventHandler(async (event): Promise<GggItemExchangeResponse> => {
  assertRateLimit(event, historyRateLimiter)
  const q = getQuery(event)
  const league = readLeagueParam(q)
  const type = typeof q.type === 'string' ? q.type : 'Currency'
  const id = typeof q.id === 'string' ? q.id : ''
  const range = typeof q.range === 'string' ? q.range : '7d'
  if (!isExchangeType(type)) throw createError({ statusCode: 400, statusMessage: 'Invalid type' })
  if (!id || id.length > MAX_PARAM_LENGTH) throw createError({ statusCode: 400, statusMessage: 'Missing or invalid id' })
  if (!isRangeMode(range)) throw createError({ statusCode: 400, statusMessage: 'Invalid range' })
  await assertKnownLeague(league)
  return readGggItemExchange(league, type as GggItemExchangeResponse['type'], id, range)
})
