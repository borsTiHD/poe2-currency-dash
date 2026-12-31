import type { GggDropsResponse } from '~~/shared/types/poe'
import { readGggDrops } from '~~/server/utils/gggStability'
import { assertKnownLeague } from '~~/server/utils/leagues'
import { historyRateLimiter } from '~~/server/utils/rateLimit'
import { assertRateLimit, readLeagueParam } from '~~/server/utils/apiRequest'

/**
 * How far the regularly traded items of a league are below their high of the last three days, in Divine Orbs
 * (`drops` keyed `type:id`), from the recorded GGG Currency Exchange hours. Always the whole league, so a
 * portfolio never has to be sent. Reads only stored data; shares the per-client budget of /api/history.
 *
 * Query: league
 */
export default defineEventHandler(async (event): Promise<GggDropsResponse> => {
  assertRateLimit(event, historyRateLimiter)
  const q = getQuery(event)
  const league = readLeagueParam(q)
  await assertKnownLeague(league)
  return readGggDrops(league)
})
