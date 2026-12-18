import {
  parsePortfolioStore,
  portfolioKey,
  serializePortfolioStore,
  upsertPosition,
  type PortfolioAddResult,
  type PortfolioPosition,
  type PortfolioStore
} from '~/utils/portfolio'

const PORTFOLIO_STORAGE_KEY = 'poe2-dashboard:portfolio:v1'

function persist(store: PortfolioStore) {
  try {
    localStorage.setItem(PORTFOLIO_STORAGE_KEY, serializePortfolioStore(store))
  } catch {
    // ignore storage errors (private mode/quota)
  }
}

/** Portfolio positions per league (localStorage, synced across tabs). */
export function usePortfolio(league: Ref<string>) {
  const store = useState<PortfolioStore>('poe2-dashboard:portfolio', () => ({}))
  const loaded = useState<boolean>('poe2-dashboard:portfolio-loaded', () => false)

  // Loaded after mount so SSR and hydration render the same (empty) state.
  if (import.meta.client) {
    onMounted(() => {
      if (loaded.value) return
      loaded.value = true
      try {
        store.value = parsePortfolioStore(localStorage.getItem(PORTFOLIO_STORAGE_KEY))
      } catch {
        store.value = {}
      }
      window.addEventListener('storage', (event) => {
        if (event.key === PORTFOLIO_STORAGE_KEY) store.value = parsePortfolioStore(event.newValue)
      })
    })
  }

  const positions = computed<PortfolioPosition[]>(() => store.value[league.value] ?? [])

  function set(next: PortfolioPosition[]) {
    if (!league.value) return
    const updated = Object.fromEntries(Object.entries(store.value).filter(([name]) => name !== league.value))
    if (next.length) updated[league.value] = next
    store.value = updated
    if (import.meta.client) persist(updated)
  }

  function upsert(position: PortfolioPosition): PortfolioAddResult {
    const { positions: next, result } = upsertPosition(positions.value, position)
    if (result === 'added' || result === 'updated') set(next)
    return result
  }

  function remove(position: Pick<PortfolioPosition, 'type' | 'id'>) {
    const key = portfolioKey(position)
    set(positions.value.filter(item => portfolioKey(item) !== key))
  }

  function replace(next: PortfolioPosition[]) {
    set(next)
  }

  function clear() {
    set([])
  }

  const leaguesWithPositions = computed(() => Object.keys(store.value).filter(name => (store.value[name]?.length ?? 0) > 0))

  return { positions, loaded: computed(() => loaded.value), leaguesWithPositions, upsert, remove, replace, clear }
}
