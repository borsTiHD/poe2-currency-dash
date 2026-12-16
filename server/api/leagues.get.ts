import { fetchLeagues } from '~~/server/utils/poeNinja'
import { LEAGUES_CACHE_MAX_AGE } from '~~/shared/types/constants'

/**
 * Proxies poe.ninja league list.
 * Cached server-side for 6h (leagues change rarely) to avoid wasting the
 * poe.ninja rate budget (~12 req / 5 min).
 */
export default defineCachedEventHandler(async () => {
  const leagues = await fetchLeagues()
  return leagues
}, {
  maxAge: LEAGUES_CACHE_MAX_AGE,
  swr: true,
  name: 'poe2-leagues',
  getKey: () => 'leagues'
})
