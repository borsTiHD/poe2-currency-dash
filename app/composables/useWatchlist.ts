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

function persist(entries: WatchlistEntry[]) {
  try {
    localStorage.setItem(WATCHLIST_STORAGE_KEY, serializeWatchlist(entries))
  } catch {
    // ignore storage errors (private mode/quota)
  }
}

/** Cross-category watchlist shared by every page (localStorage, synced across tabs). */
export function useWatchlist() {
  const entries = useState<WatchlistEntry[]>('poe2-dashboard:watchlist', () => [])
  const loaded = useState<boolean>('poe2-dashboard:watchlist-loaded', () => false)

  // Loaded after mount so SSR and hydration render the same (empty) state.
  if (import.meta.client) {
    onMounted(() => {
      if (loaded.value) return
      loaded.value = true
      try {
        entries.value = parseWatchlist(localStorage.getItem(WATCHLIST_STORAGE_KEY))
      } catch {
        entries.value = []
      }
      window.addEventListener('storage', (event) => {
        if (event.key === WATCHLIST_STORAGE_KEY) entries.value = parseWatchlist(event.newValue)
      })
    })
  }

  const keys = computed(() => new Set(entries.value.map(watchlistKey)))

  function set(next: WatchlistEntry[]) {
    entries.value = next
    if (import.meta.client) persist(next)
  }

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

  return { entries: computed(() => entries.value), loaded: computed(() => loaded.value), has, toggle, remove, move, clear }
}
