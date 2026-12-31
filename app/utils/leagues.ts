import type { PoeLeague } from '~~/shared/types/poe'
import { isHardcoreLeague } from '~~/shared/utils/leagues'

/** Keeps a league the provider still serves, else the current softcore league; `Standard` while none is marked as current. */
export function resolveLeague(preferred: string | undefined, leagues: PoeLeague[] | undefined): string {
  if (!leagues?.length) return preferred ?? ''
  if (preferred && leagues.some(league => league.name === preferred)) return preferred
  const current = leagues.filter(league => league.isCurrent)
  const fallback = current.find(league => !isHardcoreLeague(league.name))
    ?? current[0]
    ?? leagues.find(league => league.name.toLowerCase() === 'standard')
    ?? leagues[0]
  return fallback?.name ?? ''
}
