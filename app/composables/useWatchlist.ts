import {
  moveWatchlistEntry,
  parseWatchlist,
  serializeWatchlist,
  toggleWatchlistEntry,
  watchlistKey,
  type WatchlistAddResult,
  type WatchlistEntry
} from '~/utils/watchlist'

const WATCHLIST_STORAGE_KEY = 'poe2-dashboard:watchlist:v1'

/** Cross-category watchlist shared by every page (localStorage, synced across tabs). */
export function useWatchlist() {
  const { state: entries, loaded, set } = usePersistedState<WatchlistEntry[]>(WATCHLIST_STORAGE_KEY, {
    parse: parseWatchlist,
    serialize: serializeWatchlist
  })

  const keys = computed(() => new Set(entries.value.map(watchlistKey)))

  function has(entry: Pick<WatchlistEntry, 'type' | 'id'>): boolean {
    return keys.value.has(watchlistKey(entry))
  }

  function toggle(entry: WatchlistEntry): WatchlistAddResult {
    const { entries: next, result } = toggleWatchlistEntry(entries.value, entry)
    if (result === 'added' || result === 'removed') set(next)
    return result
  }

  function remove(entry: Pick<WatchlistEntry, 'type' | 'id'>) {
    const key = watchlistKey(entry)
    set(entries.value.filter(item => watchlistKey(item) !== key))
  }

  function move(key: string, offset: -1 | 1) {
    set(moveWatchlistEntry(entries.value, key, offset))
  }

  function clear() {
    set([])
  }

  return { entries: computed(() => entries.value), loaded, has, toggle, remove, move, clear }
}
