import { getExchangeProvider } from '~~/server/utils/providers'
import { fetchCurrentLeagueNames } from '~~/server/utils/providers/poe2scout'
import { LEAGUES_CACHE_MAX_AGE } from '~~/shared/types/constants'
import type { PoeLeague } from '~~/shared/types/poe'

/**
 * Returns the leagues served by the configured exchange provider, annotated
 * with the "current" flag. The flag always comes from poe2scout's league
 * endpoint (`IsCurrent`) so the UI can preselect the current league even when
 * exchange data is served by poe.ninja. Cached server-side for 6h.
 */
export default defineCachedEventHandler(async (): Promise<PoeLeague[]> => {
  const provider = getExchangeProvider()
  const leagues = await provider.fetchLeagues()
  if (provider.name === 'poe2scout' || leagues.some(l => l.isCurrent !== undefined)) {
    return leagues.map(l => ({ ...l, isCurrent: l.isCurrent === true }))
  }

  let currentNames: string[] = []
  try {
    currentNames = await fetchCurrentLeagueNames()
  } catch (err) {
    console.error('[leagues] failed to resolve current league flag', err)
  }
  const current = new Set(currentNames)
  return leagues.map(l => ({ ...l, isCurrent: current.has(l.name) }))
}, {
  maxAge: LEAGUES_CACHE_MAX_AGE,
  swr: true,
  name: 'poe2-leagues',
  getKey: () => `leagues:${getExchangeProvider().name}`
})
