import { priceSourceName, pricesAsOf } from '~/utils/priceSource'
import type { ExchangeType, MarketCategoryInfo } from '~~/shared/types/poe'
import { EXCHANGE_TYPES, CHANGE_RANGE_MODES, TRACKED_ITEMS_TYPE, isChangeRangeMode, isShortRangeMode, type ChangeRangeMode } from '~~/shared/types/constants'
import { TYPICAL_CURRENCY_IDS, TYPICAL_CURRENCY_ID_SET, TYPICAL_CURRENCY_META, type TypicalCurrencyId } from '~~/shared/utils/typicalCurrencies'
import demoFixtureIndex from '~/demo/fixture/index.json'
import { useCurrencyReference, useExchange, useGggVolumes, useLeagues, useMarket, useMovers } from '~/composables/usePoeApi'
import { useDashboardSettings } from '~/composables/useDashboardSettings'
import { useAppFeatures } from '~/composables/useAppFeatures'
import { useDemoMode } from '~/composables/useDemoMode'
import { compareByLabel, compareText } from '~/utils/sort'
import {
  MARKET_ALL_TYPES,
  MARKET_DEFAULT_PAGE_SIZE,
  MARKET_MIN_ALL_CATEGORIES,
  availableMarketCategories,
  buildMarketRowsFromExchange,
  buildMarketRowsFromOverview,
  filterMarketRows,
  marketBreadth
} from '~/utils/marketTable'

export type MarketScope = ExchangeType | typeof MARKET_ALL_TYPES

function queryString(value: unknown): string {
  const raw = Array.isArray(value) ? value[0] : value
  return typeof raw === 'string' ? raw : ''
}

function isExchangeType(value: unknown): value is ExchangeType {
  return typeof value === 'string' && (EXCHANGE_TYPES as string[]).includes(value)
}

export interface MarketScopeOption {
  label: string
  value?: MarketScope
  type?: 'label'
  disabled?: boolean
  icon?: string
}

export function useMarketTablePage() {
  const { t } = useI18n()
  const route = useRoute()
  const router = useRouter()
  const { league, type, range, invertRate, typicalTargetId, settingsLoaded } = useDashboardSettings()
  const { tradeEnabled, loaded: appFeaturesLoaded, exchangeProvider, exchangeCacheMinutes, gggExchangeEnabled } = useAppFeatures()
  const { demoMode, demoSeed, demoBuild } = useDemoMode()
  const recording = useRecording()
  const leaguesQuery = useLeagues()

  const scope = ref<MarketScope>(MARKET_ALL_TYPES)
  const search = ref('')
  const liquidOnly = ref(false)
  const categoryFilter = ref<ExchangeType[]>([])
  const page = ref(1)
  const pageSize = ref<number>(MARKET_DEFAULT_PAGE_SIZE)
  const queryApplied = ref(false)

  const demoTypes = demoBuild ? new Set<string>(demoFixtureIndex.types) : null
  const isAvailableType = (value: ExchangeType) => {
    if (value === TRACKED_ITEMS_TYPE) return tradeEnabled.value
    return !demoTypes || demoTypes.has(value)
  }

  function applyQuery() {
    const query = route.query
    const queryLeague = queryString(query.league)
    const queryType = queryString(query.type)
    const queryTarget = queryString(query.target)
    const queryRange = queryString(query.range)
    if (queryLeague) league.value = queryLeague
    if (isExchangeType(queryType)) {
      scope.value = queryType
      type.value = queryType
    } else if (queryType === MARKET_ALL_TYPES) scope.value = MARKET_ALL_TYPES
    if (TYPICAL_CURRENCY_ID_SET.has(queryTarget)) typicalTargetId.value = queryTarget as TypicalCurrencyId
    if (isChangeRangeMode(queryRange)) range.value = queryRange
    if (query.invert !== undefined) invertRate.value = queryString(query.invert) === '1'
    if (query.q !== undefined) search.value = queryString(query.q).slice(0, 100)
    if (query.liquid !== undefined) liquidOnly.value = queryString(query.liquid) === '1'
  }

  // First for the server render and hydration, then again over the stored settings.
  applyQuery()
  watchEffect(() => {
    if (queryApplied.value || !settingsLoaded.value) return
    applyQuery()
    queryApplied.value = true
  })

  watchEffect(() => {
    if (!queryApplied.value) return
    const leagues = leaguesQuery.data.value
    if (!leagues?.length) return
    if (league.value && leagues.some(l => l.name === league.value)) return
    const current = leagues.filter(l => l.isCurrent)
    const preferred = current.find(l => !/^hc\b|^hardcore\b/i.test(l.name)) ?? current[0] ?? leagues[0]
    league.value = preferred?.name ?? ''
  })

  const allMode = computed(() => scope.value === MARKET_ALL_TYPES)
  const singleType = computed<ExchangeType>(() => scope.value === MARKET_ALL_TYPES ? type.value : scope.value)

  watch(scope, (value) => {
    if (value !== MARKET_ALL_TYPES) type.value = value
  })

  watchEffect(() => {
    if (!appFeaturesLoaded.value || !queryApplied.value) return
    if (scope.value !== MARKET_ALL_TYPES && !isAvailableType(scope.value)) scope.value = 'Currency'
  })

  watch([queryApplied, league, scope, typicalTargetId, range, invertRate, search, liquidOnly], () => {
    if (!import.meta.client || !queryApplied.value) return
    const q = search.value.trim()
    router.replace({
      query: {
        ...(league.value ? { league: league.value } : {}),
        type: scope.value,
        target: typicalTargetId.value,
        range: range.value,
        ...(invertRate.value ? { invert: '1' } : {}),
        ...(q ? { q } : {}),
        ...(liquidOnly.value ? { liquid: '1' } : {})
      }
    })
  })

  const marketQuery = useMarket(league, range, queryApplied)
  const categoryInfos = computed<MarketCategoryInfo[]>(() =>
    (marketQuery.data.value?.categories ?? []).filter(category => isAvailableType(category.type)))
  const availableCategories = computed(() => availableMarketCategories(categoryInfos.value))
  const allAvailable = computed(() => availableCategories.value.length >= MARKET_MIN_ALL_CATEGORIES)
  const marketChecked = computed(() => Boolean(marketQuery.data.value) || Boolean(marketQuery.error.value))

  watchEffect(() => {
    if (!allMode.value || !marketChecked.value || marketQuery.isFetching.value) return
    if (!allAvailable.value) scope.value = isAvailableType(type.value) ? type.value : 'Currency'
  })

  const exchangeQuery = useExchange(league, singleType, computed(() => !allMode.value && queryApplied.value))
  const exchange = computed(() => {
    const data = exchangeQuery.data.value
    return data && data.league === league.value && data.type === singleType.value ? data : undefined
  })
  const externalSparkline = computed(() => !allMode.value && recording.isExternalRange(range.value, league.value, singleType.value))
  const currencyReference = useCurrencyReference(league, singleType, externalSparkline, computed(() => !allMode.value && queryApplied.value))
  const moversQuery = useMovers({
    league,
    type: singleType,
    range,
    demo: demoMode,
    demoSeed,
    demoExchange: exchangeQuery.data,
    enabled: computed(() => !allMode.value && !externalSparkline.value && queryApplied.value)
  })
  const movers = computed(() => externalSparkline.value ? undefined : moversQuery.currentData.value)

  const gggVolumesQuery = useGggVolumes(league, computed(() => gggExchangeEnabled.value && !demoBuild && queryApplied.value))
  const gggUnits = computed(() => gggVolumesQuery.currentData.value?.units)

  const allowedTypes = computed(() => new Set(availableCategories.value.map(category => category.type)))
  const rows = computed(() => {
    if (allMode.value) {
      return buildMarketRowsFromOverview(marketQuery.currentData.value, { targetId: typicalTargetId.value, invert: invertRate.value, gggUnits: gggUnits.value, gggStats: gggVolumesQuery.currentData.value })
        .filter(row => allowedTypes.value.has(row.type))
    }
    return buildMarketRowsFromExchange(exchange.value, movers.value, {
      targetId: typicalTargetId.value,
      external: externalSparkline.value,
      invert: invertRate.value,
      gggUnits: gggUnits.value,
      gggStats: gggVolumesQuery.currentData.value,
      currency: currencyReference.value
    })
  })

  const activeCategoryFilter = computed(() => {
    if (!allMode.value || !categoryFilter.value.length) return undefined
    return new Set(categoryFilter.value.filter(value => allowedTypes.value.has(value)))
  })
  const filtered = computed(() => filterMarketRows(rows.value, {
    query: search.value,
    types: activeCategoryFilter.value?.size ? activeCategoryFilter.value : undefined,
    liquidOnly: liquidOnly.value
  }))
  const breadth = computed(() => marketBreadth(filtered.value.rows))

  function toggleCategory(value: ExchangeType) {
    const current = new Set(categoryFilter.value)
    if (current.has(value)) current.delete(value)
    else current.add(value)
    categoryFilter.value = [...current]
  }

  watch([scope, league, search, liquidOnly, categoryFilter, pageSize, range], () => {
    page.value = 1
  })

  const loading = computed(() => {
    if (!league.value || !queryApplied.value) return true
    if (allMode.value) return marketQuery.isLoading.value || (!marketQuery.currentData.value && marketQuery.isFetching.value)
    return exchangeQuery.isLoading.value || (!externalSparkline.value && moversQuery.isLoading.value)
  })
  const error = computed(() => Boolean(allMode.value ? marketQuery.error.value : exchangeQuery.error.value))

  const snapshotWindow = computed(() => {
    if (allMode.value) {
      const infos = availableCategories.value
      const latest = infos.map(info => info.latestAt).filter((value): value is number => value !== null)
      const starts = infos.map(info => info.startAt).filter((value): value is number => value !== null)
      if (!latest.length) return null
      return {
        from: starts.length ? Math.min(...starts) : null,
        to: Math.max(...latest),
        oldestLatest: Math.min(...latest)
      }
    }
    const data = movers.value
    return data?.start && data.end ? { from: data.start.t, to: data.end.t, oldestLatest: data.end.t } : null
  })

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

  const visibleTypes = computed(() => EXCHANGE_TYPES.filter(isAvailableType))
  const scopeOptions = computed<MarketScopeOption[][]>(() => {
    const allLabel = t('marketTable.allCategories', {
      available: availableCategories.value.length,
      total: visibleTypes.value.length
    })
    const primary = (['Currency', TRACKED_ITEMS_TYPE] as ExchangeType[])
      .filter(isAvailableType)
      .map(value => ({ label: t(`categories.${value}`), value: value as MarketScope }))
    const others = visibleTypes.value
      .filter(value => value !== 'Currency' && value !== TRACKED_ITEMS_TYPE)
      .map(value => ({ label: t(`categories.${value}`), value: value as MarketScope }))
      .sort(compareByLabel)
    return [
      [{ label: allLabel, value: MARKET_ALL_TYPES, disabled: !allAvailable.value, icon: 'i-lucide-database' }],
      [{ type: 'label', label: t('targetGroups.primary') }, ...primary],
      [{ type: 'label', label: t('targetGroups.otherCategories') }, ...others]
    ]
  })

  const notRecorded = computed(() => !demoBuild && !allMode.value && Boolean(league.value) && recording.isNotRecorded(league.value, singleType.value))

  watchEffect(() => {
    if (!queryApplied.value || !notRecorded.value || singleType.value === TRACKED_ITEMS_TYPE) return
    range.value = '7d'
  })

  const rangeOptions = computed(() => CHANGE_RANGE_MODES.map((value: ChangeRangeMode) => {
    const external = !allMode.value && recording.isExternalRange(value, league.value, singleType.value)
    const disabled = !external && notRecorded.value
    return {
      label: external
        ? t('ranges.7d', { provider: exchangeProvider.value })
        : disabled
          ? t('watchlist.rangeNotRecorded', { range: t(`recommendation.ranges.${value}`) })
          : t(isShortRangeMode(value) ? 'watchlist.rangeShortSnapshots' : 'watchlist.rangeSnapshots', { range: t(`recommendation.ranges.${value}`) }),
      value,
      external,
      disabled
    }
  }))

  const fetchedAt = computed(() => allMode.value || !exchange.value ? null : pricesAsOf(exchange.value))
  const sourceName = computed(() => priceSourceName(exchange.value, exchangeProvider.value))

  return {
    league,
    scope,
    allMode,
    singleType,
    range,
    invertRate,
    typicalTargetId,
    search,
    liquidOnly,
    categoryFilter,
    toggleCategory,
    page,
    pageSize,
    rows,
    filtered,
    breadth,
    loading,
    error,
    externalSparkline,
    snapshotWindow,
    categoryInfos,
    availableCategories,
    allAvailable,
    marketChecked,
    intervalMinutes: computed(() => marketQuery.data.value?.intervalMinutes ?? null),
    targetName,
    targetImage,
    targetOptions,
    leagueOptions,
    scopeOptions,
    rangeOptions,
    fetchedAt,
    leaguesQuery,
    exchangeProvider,
    sourceName,
    exchangeCacheMinutes
  }
}
