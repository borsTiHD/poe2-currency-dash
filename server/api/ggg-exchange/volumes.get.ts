import type { GggVolumesResponse } from '~~/shared/types/poe'
import { readGggLeagueVolumes } from '~~/server/utils/gggVolumes'
import { assertKnownLeague } from '~~/server/utils/leagues'
import { historyRateLimiter } from '~~/server/utils/rateLimit'
import { assertRateLimit, readLeagueParam } from '~~/server/utils/apiRequest'

/**
 * GGG Currency Exchange volume of the last 24 stored hours for every matched line of a league
 * (`units` keyed `type:id`). Reads only stored data; shares the per-client budget of /api/history.
 *
 * Query: league
 */
export default defineEventHandler(async (event): Promise<GggVolumesResponse> => {
  assertRateLimit(event, historyRateLimiter)
  const q = getQuery(event)
  const league = readLeagueParam(q)
  await assertKnownLeague(league)
  return readGggLeagueVolumes(league)
})
