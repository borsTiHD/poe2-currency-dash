import type { GggVolumesResponse } from '~~/shared/types/poe'
import { readGggLeagueVolumes } from '~~/server/utils/gggVolumes'
import { assertKnownLeague } from '~~/server/utils/leagues'
import { historyRateLimiter } from '~~/server/utils/rateLimit'
import { resolveClientIp } from '~~/server/utils/trustProxy'

const MAX_PARAM_LENGTH = 200

/**
 * GGG Currency Exchange volume of the last 24 stored hours for every matched line of a league
 * (`units` keyed `type:id`). Reads only stored data; shares the per-client budget of /api/history.
 *
 * Query: league
 */
export default defineEventHandler(async (event): Promise<GggVolumesResponse> => {
  const limit = historyRateLimiter.hit(resolveClientIp(event))
  if (!limit.ok) {
    setResponseHeader(event, 'Retry-After', Math.max(1, Math.ceil(limit.retryAfterMs / 1000)))
    throw createError({ statusCode: 429, statusMessage: 'Too many history requests. Please slow down.' })
  }
  const q = getQuery(event)
  const league = typeof q.league === 'string' ? q.league : ''
  if (!league || league.length > MAX_PARAM_LENGTH) throw createError({ statusCode: 400, statusMessage: 'Missing or invalid league' })
  await assertKnownLeague(league)
  return readGggLeagueVolumes(league)
})
