import type { ExchangeType, TrackedItemsResponse } from '~~/shared/types/poe'
import { TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'

/**
 * Why a detail page has nothing to show. Tracked items exist before their first price, everything else is unknown:
 * `checking` = not known yet, `fetching` = the server asks for the price right now, `noPrice` = tracked without a
 * price, `otherLeague` = prices are only fetched for other leagues, `untracked` = no active tracked item.
 */
export type MissingItemReason = 'unknown' | 'checking' | 'fetching' | 'noPrice' | 'otherLeague' | 'untracked'

export function missingItemReason(options: {
  id: string
  type: ExchangeType
  leagueNotRecorded: boolean
  tracked: TrackedItemsResponse | undefined
  failed: boolean
}): MissingItemReason {
  const { id, type, tracked } = options
  if (type !== TRACKED_ITEMS_TYPE) return 'unknown'
  if (!tracked) return options.failed ? 'unknown' : 'checking'
  if (!tracked.items.some(item => item.id === id)) return 'untracked'
  if (options.leagueNotRecorded) return 'otherLeague'
  return tracked.refreshing.includes(id) ? 'fetching' : 'noPrice'
}
