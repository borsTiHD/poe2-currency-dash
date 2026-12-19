import { TYPICAL_CURRENCY_ID_SET, TYPICAL_CURRENCY_META, type TypicalCurrencyId } from '~~/shared/utils/typicalCurrencies'
import { useLeagues } from '~/composables/usePoeApi'
import { useDashboardSettings } from '~/composables/useDashboardSettings'
import { useAppFeatures } from '~/composables/useAppFeatures'
import { useWatchlistRows } from '~/composables/useWatchlistRows'
import { miniRefreshIntervalMs, parseMiniQuery } from '~/utils/miniView'
import { resolveLines } from '~/utils/rates'

/** State of the `/mini` view: entries from the URL (or the local watchlist), league/target fallbacks from the dashboard settings; never writes settings. */
export function useMiniView() {
  const route = useRoute()
  const options = computed(() => parseMiniQuery(route.query))
  const settings = useDashboardSettings()
  const watchlist = useWatchlist()
  const leaguesQuery = useLeagues()
  const { exchangeCacheMinutes } = useAppFeatures()

  const fallbackLeague = computed(() => {
    const leagues = leaguesQuery.data.value ?? []
    if (settings.league.value && leagues.some(l => l.name === settings.league.value)) return settings.league.value
    const current = leagues.filter(l => l.isCurrent)
    return (current.find(l => !/^hc\b|^hardcore\b/i.test(l.name)) ?? current[0] ?? leagues[0])?.name ?? ''
  })
  const league = computed(() => options.value.league ?? (settings.settingsLoaded.value ? fallbackLeague.value : ''))
  const range = computed(() => options.value.range)
  const invert = computed(() => options.value.invert)
  const targetId = computed(() => options.value.target ?? settings.typicalTargetId.value)
  const entries = computed(() => options.value.source === 'watchlist' ? watchlist.entries.value : options.value.items)
  const ready = computed(() => options.value.source !== 'watchlist' || watchlist.loaded.value)
  const refetchIntervalMs = computed(() => miniRefreshIntervalMs(exchangeCacheMinutes.value))

  const { rows, categories, fetchedAt } = useWatchlistRows({
    entries,
    league,
    range,
    targetId,
    invert,
    refetchIntervalMs
  })

  const target = computed(() => {
    const id = targetId.value
    if (TYPICAL_CURRENCY_ID_SET.has(id)) return { id, ...TYPICAL_CURRENCY_META[id as TypicalCurrencyId] }
    for (const state of Object.values(categories.value)) {
      const line = state?.exchange ? resolveLines(state.exchange).find(item => item.id === id) : undefined
      if (line) return { id, name: line.name, image: line.image }
    }
    return { id, name: id, image: undefined as string | undefined }
  })

  return {
    options,
    league,
    range,
    invert,
    target,
    rows,
    ready,
    fetchedAt,
    refetchIntervalMs
  }
}
