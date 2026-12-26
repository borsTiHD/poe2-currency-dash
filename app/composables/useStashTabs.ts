import type { StashLayoutId } from '~/utils/stashLayouts'
import { emptyStashStore, learnIcons, parseStashStore, type StashIcon, type StashStore, type StashTabRecord, type StashTabRecords } from '~/utils/stashTabs'

const STASH_STORAGE_KEY = 'poe2-dashboard:stash-tabs:v1'

/** Last known content per stash tab and league plus the named icons (localStorage, read fresh so browser tabs agree). */
export function useStashTabs() {
  /** Copy of the tabs for the page, loaded after mount like the portfolio. */
  const leagues = useState<Record<string, StashTabRecords>>('poe2-dashboard:stash-tabs', () => ({}))
  const loaded = useState<boolean>('poe2-dashboard:stash-tabs-loaded', () => false)

  function read(): StashStore {
    try {
      return parseStashStore(localStorage.getItem(STASH_STORAGE_KEY))
    } catch {
      return emptyStashStore()
    }
  }

  function write(store: StashStore) {
    try {
      localStorage.setItem(STASH_STORAGE_KEY, JSON.stringify(store))
      leagues.value = store.leagues
    } catch {
      // ignore storage errors (private mode/quota)
    }
  }

  if (import.meta.client) {
    onMounted(() => {
      if (loaded.value) return
      loaded.value = true
      leagues.value = read().leagues
      window.addEventListener('storage', (event) => {
        if (event.key === STASH_STORAGE_KEY) leagues.value = parseStashStore(event.newValue).leagues
      })
    })
  }

  /** Stores the content of a tab (null forgets it) and returns what was stored before. */
  function saveTab(league: string, id: StashLayoutId, record: StashTabRecord | null): StashTabRecord | null {
    const store = read()
    const { [id]: previous, ...others } = store.leagues[league] ?? {}
    write({ ...store, leagues: { ...store.leagues, [league]: record ? { ...others, [id]: record } : others } })
    return previous ?? null
  }

  function forgetLeague(league: string) {
    const store = read()
    write({ ...store, leagues: Object.fromEntries(Object.entries(store.leagues).filter(([name]) => name !== league)) })
  }

  function saveIcons(icons: StashIcon[]) {
    if (!icons.length) return
    const store = read()
    write({ ...store, icons: learnIcons(store.icons, icons) })
  }

  return { leagues, read, saveTab, forgetLeague, saveIcons }
}
