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

/** Portfolio positions per league (localStorage, synced across tabs). */
export function usePortfolio(league: Ref<string>) {
  const { state: store, loaded, set: setStore } = usePersistedState<PortfolioStore>(PORTFOLIO_STORAGE_KEY, {
    parse: parsePortfolioStore,
    serialize: serializePortfolioStore
  })

  const positions = computed<PortfolioPosition[]>(() => store.value[league.value] ?? [])

  function set(next: PortfolioPosition[]) {
    if (!league.value) return
    const updated = Object.fromEntries(Object.entries(store.value).filter(([name]) => name !== league.value))
    if (next.length) updated[league.value] = next
    setStore(updated)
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

  return { positions, loaded, leaguesWithPositions, upsert, remove, replace, clear }
}
