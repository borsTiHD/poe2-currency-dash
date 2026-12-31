import { parseWatchlist, watchlistKey, type WatchlistEntry } from '~/utils/watchlist'
import type { CurrencyDetailLinkQuery } from '~/utils/routes'

export const MAX_RECENT_ITEMS = 6
/** Rows shown at once; a longer list only slows down the dialog, one more word narrows it faster. */
export const MAX_SEARCH_RESULTS = 50

export function parseRecentItems(raw: string | null): WatchlistEntry[] {
  return parseWatchlist(raw).slice(0, MAX_RECENT_ITEMS)
}

/** Newest first, every item once. */
export function addRecentItem(entries: WatchlistEntry[], entry: WatchlistEntry): WatchlistEntry[] {
  const key = watchlistKey(entry)
  return [entry, ...entries.filter(item => watchlistKey(item) !== key)].slice(0, MAX_RECENT_ITEMS)
}

type SearchView = Pick<CurrencyDetailLinkQuery, 'league' | 'range' | 'invert' | 'amount'>

/** Detail pages keep league, range and direction in the URL, every other page in the stored settings. */
export function searchView(
  route: { path: string, query: Record<string, unknown> },
  stored: SearchView
): SearchView {
  if (!route.path.startsWith('/currency/')) return stored
  const text = (value: unknown) => typeof value === 'string' && value ? value : undefined
  const invert = route.query.invert === '1'
  return {
    league: text(route.query.league) ?? stored.league,
    range: text(route.query.range) ?? stored.range,
    invert,
    amount: invert ? Number(text(route.query.amount) ?? 1) : undefined
  }
}
