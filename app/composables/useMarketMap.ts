import { priceSourceName, pricesAsOf } from '~/utils/priceSource'
import type { ExchangeType } from '~~/shared/types/poe'
import { EXCHANGE_TYPES, CHANGE_RANGE_MODES, TRACKED_ITEMS_TYPE, isChangeRangeMode, isShortRangeMode, type ChangeRangeMode } from '~~/shared/types/constants'
import { TYPICAL_CURRENCY_IDS, TYPICAL_CURRENCY_ID_SET, TYPICAL_CURRENCY_META, type TypicalCurrencyId } from '~~/shared/utils/typicalCurrencies'
import demoFixtureIndex from '~/demo/fixture/index.json'
import { useCurrencyReference, useExchange, useGggVolumes, useLeagues, useMovers } from '~/composables/usePoeApi'
import { useDashboardSettings } from '~/composables/useDashboardSettings'
import { useAppFeatures } from '~/composables/useAppFeatures'
import { useDemoMode } from '~/composables/useDemoMode'
import { compareByLabel, compareText } from '~/utils/sort'
import {
  MARKET_MAP_CHANGE_CAP,
  buildMarketMapData,
  isMarketMapSizeMode,
  isMarketMapSizeSource,
  marketMapBreadth,
  type MarketMapSizeMode,
  type MarketMapSizeSource
} from '~/utils/marketMap'

function queryString(value: unknown): string {
  const raw = Array.isArray(value) ? value[0] : value
  return typeof raw === 'string' ? raw : ''
}

function isExchangeType(value: unknown): value is ExchangeType {
  return typeof value === 'string' && (EXCHANGE_TYPES as string[]).includes(value)
}

export function useMarketMap() {
  const { t, locale } = useI18n()
  const route = useRoute()
  const router = useRouter()
  const { league, type, range, invertRate, typicalTargetId, settingsLoaded } = useDashboardSettings()
  const { tradeEnabled, loaded: appFeaturesLoaded, exchangeProvider, gggExchangeEnabled } = useAppFeatures()
  const { demoMode, demoSeed, demoBuild } = useDemoMode()
  const recording = useRecording()
  const leaguesQuery = useLeagues()

  const sizeMode = ref<MarketMapSizeMode>('sqrt')
  const sizeSource = ref<MarketMapSizeSource>('provider')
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
    const querySize = queryString(query.size)
    if (queryLeague) league.value = queryLeague
    if (isExchangeType(queryType)) type.value = queryType
    if (TYPICAL_CURRENCY_ID_SET.has(queryTarget)) typicalTargetId.value = queryTarget as TypicalCurrencyId
    if (isChangeRangeMode(queryRange)) range.value = queryRange
    if (isMarketMapSizeMode(querySize)) sizeMode.value = querySize
    const querySource = queryString(query.source)
    if (isMarketMapSizeSource(querySource)) sizeSource.value = querySource
    if (query.invert !== undefined) invertRate.value = queryString(query.invert) === '1'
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

  watchEffect(() => {
    if (!appFeaturesLoaded.value || !queryApplied.value) return
    if (!isAvailableType(type.value)) type.value = 'Currency'
  })

  watch([queryApplied, league, type, typicalTargetId, range, sizeMode, sizeSource, invertRate], () => {
    if (!import.meta.client || !queryApplied.value) return
    router.replace({
      query: {
        ...(league.value ? { league: league.value } : {}),
        type: type.value,
        target: typicalTargetId.value,
        range: range.value,
        ...(sizeMode.value === 'sqrt' ? {} : { size: sizeMode.value }),
        ...(sizeSource.value === 'provider' ? {} : { source: sizeSource.value }),
        ...(invertRate.value ? { invert: '1' } : {})
      }
    })
  })

  const exchangeQuery = useExchange(league, type, queryApplied)
  const exchange = computed(() => {
    const data = exchangeQuery.data.value
    return data && data.league === league.value && data.type === type.value ? data : undefined
  })
  const externalSparkline = computed(() => recording.isExternalRange(range.value, league.value, type.value))
  const currencyReference = useCurrencyReference(league, type, externalSparkline, queryApplied)
  const moversQuery = useMovers({
    league,
    type,
    range,
    demo: demoMode,
    demoSeed,
    demoExchange: exchangeQuery.data,
    enabled: computed(() => !externalSparkline.value && queryApplied.value)
  })
  const movers = computed(() => {
    if (externalSparkline.value) return undefined
    const data = moversQuery.currentData.value
    return data && data.league === league.value && data.type === type.value && data.range === range.value ? data : undefined
  })
  const snapshotWindow = computed(() => {
    const data = movers.value
    return data?.start && data.end ? { from: data.start.t, to: data.end.t } : null
  })
  const noSnapshotHistory = computed(() => !externalSparkline.value
    && !moversQuery.isLoading.value
    && Boolean(movers.value)
    && !snapshotWindow.value)

  const gggVolumesQuery = useGggVolumes(league, computed(() => gggExchangeEnabled.value && !demoBuild && queryApplied.value))
  const gggUnits = computed(() => gggVolumesQuery.currentData.value?.units)
  const gggAvailable = computed(() => {
    const units = gggUnits.value
    return Boolean(units && exchange.value?.lines.some(line => (units[`${type.value}:${line.id}`] ?? 0) > 0))
  })
  const data = computed(() => buildMarketMapData(exchange.value, movers.value, {
    targetId: typicalTargetId.value,
    external: externalSparkline.value,
    invert: invertRate.value,
    sizeSource: sizeSource.value,
    gggUnits: gggUnits.value,
    gggStats: gggVolumesQuery.currentData.value?.stats,
    currency: currencyReference.value
  }))
  const changeCap = computed(() => MARKET_MAP_CHANGE_CAP[range.value])
  const breadth = computed(() => marketMapBreadth(data.value.items, changeCap.value))
  const loading = computed(() => !league.value
    || exchangeQuery.isLoading.value
    || (!externalSparkline.value && moversQuery.isLoading.value))
  const error = computed(() => Boolean(exchangeQuery.error.value))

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

  const typeOptions = computed<Array<Array<{ label: string, value?: ExchangeType, type?: 'label' }>>>(() => {
    const primary = (['Currency', TRACKED_ITEMS_TYPE] as ExchangeType[])
      .filter(isAvailableType)
      .map(value => ({ label: t(`categories.${value}`), value }))
    const others = EXCHANGE_TYPES
      .filter(value => value !== 'Currency' && value !== TRACKED_ITEMS_TYPE && isAvailableType(value))
      .map(value => ({ label: t(`categories.${value}`), value }))
      .sort(compareByLabel)
    return [
      [{ type: 'label', label: t('targetGroups.primary') }, ...primary],
      [{ type: 'label', label: t('targetGroups.otherCategories') }, ...others]
    ]
  })

  const notRecorded = computed(() => !demoBuild && Boolean(league.value) && recording.isNotRecorded(league.value, type.value))

  watchEffect(() => {
    if (!queryApplied.value || !notRecorded.value || type.value === TRACKED_ITEMS_TYPE) return
    range.value = '7d'
  })

  const rangeOptions = computed(() => CHANGE_RANGE_MODES.map((value: ChangeRangeMode) => {
    const external = recording.isExternalRange(value, league.value, type.value)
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

  const sourceName = computed(() => priceSourceName(exchange.value, exchangeProvider.value))

  const sizeSourceOptions = computed(() => [
    { label: sourceName.value, value: 'provider' as MarketMapSizeSource },
    { label: t('marketMap.sourceGgg'), value: 'ggg' as MarketMapSizeSource }
  ])

  const sizeOptions = computed(() => [
    { label: t('marketMap.sizeSqrt'), value: 'sqrt' as MarketMapSizeMode },
    { label: t('marketMap.sizeLinear'), value: 'linear' as MarketMapSizeMode },
    { label: t('marketMap.sizeEqual'), value: 'equal' as MarketMapSizeMode }
  ])

  const primaryName = computed(() => {
    const primary = exchange.value?.core.primary
    if (!primary) return ''
    if (TYPICAL_CURRENCY_ID_SET.has(primary)) return TYPICAL_CURRENCY_META[primary as TypicalCurrencyId].name
    return exchange.value?.items.find(item => item.id === primary)?.name ?? primary
  })

  const fetchedAt = computed(() => {
    const ts = exchange.value ? pricesAsOf(exchange.value) : null
    return ts ? new Date(ts).toLocaleString(locale.value) : null
  })

  return {
    league,
    type,
    range,
    invertRate,
    typicalTargetId,
    sizeMode,
    sizeSource,
    sizeSourceOptions,
    gggAvailable,
    data,
    changeCap,
    breadth,
    loading,
    error,
    externalSparkline,
    snapshotWindow,
    noSnapshotHistory,
    targetName,
    targetImage,
    targetOptions,
    leagueOptions,
    typeOptions,
    rangeOptions,
    sizeOptions,
    fetchedAt,
    primaryName,
    leaguesQuery,
    exchangeProvider,
    sourceName
  }
}
