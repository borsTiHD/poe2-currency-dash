import type { GggDropsResponse } from '~~/shared/types/poe'
import { readGggDrops } from '~~/server/utils/gggStability'
import { assertKnownLeague } from '~~/server/utils/leagues'
import { historyRateLimiter } from '~~/server/utils/rateLimit'
import { resolveClientIp } from '~~/server/utils/trustProxy'

const MAX_PARAM_LENGTH = 200

/**
 * How far the regularly traded items of a league are below their high of the last three days, in Divine Orbs
 * (`drops` keyed `type:id`), from the recorded GGG Currency Exchange hours. Always the whole league, so a
 * portfolio never has to be sent. Reads only stored data; shares the per-client budget of /api/history.
 *
 * Query: league
 */
export default defineEventHandler(async (event): Promise<GggDropsResponse> => {
  const limit = historyRateLimiter.hit(resolveClientIp(event))
  if (!limit.ok) {
    setResponseHeader(event, 'Retry-After', Math.max(1, Math.ceil(limit.retryAfterMs / 1000)))
    throw createError({ statusCode: 429, statusMessage: 'Too many history requests. Please slow down.' })
  }
  const q = getQuery(event)
  const league = typeof q.league === 'string' ? q.league : ''
  if (!league || league.length > MAX_PARAM_LENGTH) throw createError({ statusCode: 400, statusMessage: 'Missing or invalid league' })
  await assertKnownLeague(league)
  return readGggDrops(league)
})
