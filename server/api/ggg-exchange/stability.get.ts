import type { GggStabilityResponse } from '~~/shared/types/poe'
import { readGggStability } from '~~/server/utils/gggStability'
import { assertKnownLeague } from '~~/server/utils/leagues'
import { historyRateLimiter } from '~~/server/utils/rateLimit'
import { assertRateLimit, readLeagueParam } from '~~/server/utils/apiRequest'

/**
 * Items of a league that kept their value best in Divine Orbs over the last three days, from the recorded
 * GGG Currency Exchange hours. Reads only stored data; shares the per-client budget of /api/history.
 *
 * Query: league
 */
export default defineEventHandler(async (event): Promise<GggStabilityResponse> => {
  assertRateLimit(event, historyRateLimiter)
  const q = getQuery(event)
  const league = readLeagueParam(q)
  await assertKnownLeague(league)
  return readGggStability(league)
})
