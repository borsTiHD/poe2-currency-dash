import type { GggArbitrageCurrency, GggArbitrageResponse, GggArbitrageWindow } from '~~/shared/types/poe'
import { GGG_ARBITRAGE_CURRENCIES, GGG_ARBITRAGE_WINDOWS } from '~~/shared/utils/gggArbitrage'
import { readGggArbitrage } from '~~/server/utils/gggArbitrage'
import { assertKnownLeague } from '~~/server/utils/leagues'
import { historyRateLimiter } from '~~/server/utils/rateLimit'
import { assertRateLimit, readLeagueParam } from '~~/server/utils/apiRequest'

/**
 * Experimental: direct rates against a main currency vs. the detour over the other two from the recorded GGG exchange
 * hours (newest window plus the deviation of the previous ones). Only stored data; shares the per-client
 * budget of /api/history.
 *
 * Query: league, base (exalted|divine|chaos, default exalted), window (1|3|6|12|24 hours, default 6)
 */
export default defineEventHandler(async (event): Promise<GggArbitrageResponse> => {
  assertRateLimit(event, historyRateLimiter)
  const q = getQuery(event)
  const league = readLeagueParam(q)
  const window = Number(typeof q.window === 'string' ? q.window : '6') as GggArbitrageWindow
  const base = (typeof q.base === 'string' ? q.base : 'exalted') as GggArbitrageCurrency
  if (!GGG_ARBITRAGE_WINDOWS.includes(window)) throw createError({ statusCode: 400, statusMessage: 'Invalid window' })
  if (!GGG_ARBITRAGE_CURRENCIES.includes(base)) throw createError({ statusCode: 400, statusMessage: 'Invalid base' })
  await assertKnownLeague(league)
  return readGggArbitrage(league, base, window)
})
