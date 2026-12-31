import type { LocationQuery } from 'vue-router'
import { priceSourceName, pricesAsOf } from '~/utils/priceSource'
import type { ExchangeType } from '~~/shared/types/poe'
import { isChangeRangeMode, isExchangeType } from '~~/shared/types/constants'
import { TYPICAL_CURRENCY_ID_SET, TYPICAL_CURRENCY_META, type TypicalCurrencyId } from '~~/shared/utils/typicalCurrencies'
import { useCurrencyReference, useExchange, useGggVolumes, useMovers } from '~/composables/usePoeApi'
import { useDashboardSettings } from '~/composables/useDashboardSettings'
import { useAppFeatures } from '~/composables/useAppFeatures'
import { useDemoMode } from '~/composables/useDemoMode'
import { queryString } from '~/utils/query'
import {
  MARKET_MAP_CHANGE_CAP,
  buildMarketMapData,
  isMarketMapSizeMode,
  isMarketMapSizeSource,
  marketMapBreadth,
  type MarketMapSizeMode,
  type MarketMapSizeSource
} from '~/utils/marketMap'

export function useMarketMap() {
  const { t, locale } = useI18n()
  const { league, type, range, invertRate, typicalTargetId, settingsLoaded } = useDashboardSettings()
  const { loaded: appFeaturesLoaded, exchangeProvider, gggExchangeEnabled } = useAppFeatures()
  const { demoMode, demoSeed, demoBuild } = useDemoMode()
  const recording = useRecording()

  const sizeMode = ref<MarketMapSizeMode>('sqrt')
  const sizeSource = ref<MarketMapSizeSource>('provider')

  const { isAvailableType, primaryOptions, otherOptions } = useCategoryOptions()

  function readQuery(query: LocationQuery) {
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

  const { queryApplied } = useQuerySync({
    settingsLoaded,
    read: readQuery,
    write: () => ({
      ...(league.value ? { league: league.value } : {}),
      type: type.value,
      target: typicalTargetId.value,
      range: range.value,
      ...(sizeMode.value === 'sqrt' ? {} : { size: sizeMode.value }),
      ...(sizeSource.value === 'provider' ? {} : { source: sizeSource.value }),
      ...(invertRate.value ? { invert: '1' } : {})
    })
  })
  const { leaguesQuery, leagueOptions } = useLeagueSelection(league, queryApplied)

  watchEffect(() => {
    if (!appFeaturesLoaded.value || !queryApplied.value) return
    if (!isAvailableType(type.value)) type.value = 'Currency'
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

  const { targetName, targetImage, targetOptions } = useTypicalTargetOptions(typicalTargetId)

  const typeOptions = computed<Array<Array<{ label: string, value?: ExchangeType, type?: 'label' }>>>(() => [
    [{ type: 'label', label: t('targetGroups.primary') }, ...primaryOptions.value],
    [{ type: 'label', label: t('targetGroups.otherCategories') }, ...otherOptions.value]
  ])

  const { rangeOptions } = useChangeRangeOptions({ league, type, range, ready: queryApplied })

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
