import type { ExchangeApiResponse, ExchangeType, MoversApiResponse } from '~~/shared/types/poe'
import { RANGE_MODES, TRACKED_ITEMS_TYPE, type RangeMode } from '~~/shared/types/constants'
import { TYPICAL_CURRENCY_IDS, TYPICAL_CURRENCY_META, type TypicalCurrencyId } from '~~/shared/utils/typicalCurrencies'
import { buildDemoMoversResponse, demoBaseFromExchange } from '~~/shared/utils/demoHistory'
import { useExchanges, useLeagues, useMoversMany } from '~/composables/usePoeApi'
import { useDashboardSettings } from '~/composables/useDashboardSettings'
import { useDemoMode } from '~/composables/useDemoMode'
import { useAppFeatures } from '~/composables/useAppFeatures'
import { usesExternalSparkline } from '~/utils/rates'
import { compareText } from '~/utils/sort'
import {
  buildWatchlistRows,
  sortWatchlistRows,
  watchlistTypes,
  type WatchlistCategoryState,
  type WatchlistSort
} from '~/utils/watchlist'

export function useWatchlistPage() {
  const { t } = useI18n()
  const { league, range, invertRate, typicalTargetId, settingsLoaded } = useDashboardSettings()
  const { demoMode, demoSeed } = useDemoMode()
  const { exchangeProvider, tradeEnabled } = useAppFeatures()
  const watchlist = useWatchlist()
  const leaguesQuery = useLeagues()
  const sort = ref<WatchlistSort>('custom')

  watchEffect(() => {
    if (import.meta.client && !settingsLoaded.value) return
    const leagues = leaguesQuery.data.value
    if (!leagues?.length) return
    if (league.value && leagues.some(l => l.name === league.value)) return
    const current = leagues.filter(l => l.isCurrent)
    const preferred = current.find(l => !/^hc\b|^hardcore\b/i.test(l.name)) ?? current[0] ?? leagues[0]
    league.value = preferred?.name ?? ''
  })

  const types = computed(() => watchlistTypes(watchlist.entries.value)
    .filter(type => type !== TRACKED_ITEMS_TYPE || tradeEnabled.value))
  const snapshotTypes = computed(() => demoMode.value
    ? []
    : types.value.filter(type => !usesExternalSparkline(range.value, type)))

  const exchangeResults = useExchanges(league, types)
  const moversResults = useMoversMany(league, snapshotTypes, range)

  const categories = computed(() => {
    const out: Partial<Record<ExchangeType, WatchlistCategoryState>> = {}
    types.value.forEach((type, index) => {
      const result = exchangeResults.value[index]
      const data = result?.data as ExchangeApiResponse | undefined
      const exchange = data && data.league === league.value && data.type === type ? data : undefined
      out[type] = {
        exchange,
        movers: moversFor(type, exchange),
        loading: Boolean(result?.isLoading) || !league.value,
        error: Boolean(result?.isError)
      }
    })
    return out
  })

  function moversFor(type: ExchangeType, exchange: ExchangeApiResponse | undefined): MoversApiResponse | undefined {
    if (usesExternalSparkline(range.value, type)) return undefined
    if (demoMode.value) {
      if (!exchange) return undefined
      return buildDemoMoversResponse({
        league: league.value,
        type,
        range: range.value,
        base: demoBaseFromExchange(exchange),
        seed: demoSeed.value || 1
      })
    }
    const index = snapshotTypes.value.indexOf(type)
    const data = index >= 0 ? moversResults.value[index]?.data as MoversApiResponse | undefined : undefined
    return data && data.league === league.value && data.type === type && data.range === range.value ? data : undefined
  }

  const rows = computed(() => sortWatchlistRows(buildWatchlistRows(
    watchlist.entries.value.filter(entry => entry.type !== TRACKED_ITEMS_TYPE || tradeEnabled.value),
    categories.value,
    { targetId: typicalTargetId.value, range: range.value, invert: invertRate.value }
  ), sort.value))

  const targetName = computed(() => TYPICAL_CURRENCY_META[typicalTargetId.value].name)
  const targetImage = computed(() => TYPICAL_CURRENCY_META[typicalTargetId.value].image)
  const targetOptions = computed(() => TYPICAL_CURRENCY_IDS.map(id => ({
    label: TYPICAL_CURRENCY_META[id].name,
    value: id as TypicalCurrencyId,
    avatar: { src: TYPICAL_CURRENCY_META[id].image, alt: TYPICAL_CURRENCY_META[id].name }
  })))

  const leagueOptions = computed(() =>
    (leaguesQuery.data.value ?? [])
      .map(l => ({
        label: l.isCurrent ? t('common.currentLeague', { name: l.name }) : l.name,
        value: l.name
      }))
      .sort((a, b) => compareText(a.value, b.value))
  )

  const rangeOptions = computed(() => RANGE_MODES.map((value: RangeMode) => ({
    label: value === '7d'
      ? t('watchlist.range7d', { provider: exchangeProvider.value })
      : t('watchlist.rangeSnapshots', { range: t(`recommendation.ranges.${value}`) }),
    value,
    external: value === '7d'
  })))

  const sortOptions = computed(() => [
    { label: t('watchlist.sortCustom'), value: 'custom' as WatchlistSort },
    { label: t('watchlist.sortChange'), value: 'change' as WatchlistSort },
    { label: t('watchlist.sortName'), value: 'name' as WatchlistSort }
  ])

  return {
    league,
    range,
    invertRate,
    typicalTargetId,
    sort,
    rows,
    types,
    targetName,
    targetImage,
    targetOptions,
    leagueOptions,
    rangeOptions,
    sortOptions,
    leaguesQuery,
    watchlist
  }
}
