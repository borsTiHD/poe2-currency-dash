import type { CurrencySeries, ExchangeType } from '~~/shared/types/poe'
import { parseIndicators, serializeIndicators, type ChartIndicator } from '~/utils/indicators'
import { DEFAULT_TARGET_ID, EXCHANGE_TYPES, TRACKED_ITEMS_SOURCE_NAME, TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import {
  buildSeriesWithTargetSparkline,
  buildTargetOptionGroups,
  invertCurrencySeries,
  rangeToMs,
  resolveLines,
  resolveTypicalCurrencyLines,
  seriesForRange,
  toTarget,
  usesExternalSparkline,
  type ResolvedLine
} from '~/utils/rates'
import { useExchange, useHistory, useLeagues } from '~/composables/usePoeApi'
import { loadTargetPreference, resolvePreferredTargetId, saveTargetSelection, type RangeMode } from '~/composables/useDashboardSettings'
import { useDemoMode } from '~/composables/useDemoMode'
import { useAppFeatures } from '~/composables/useAppFeatures'
import { TYPICAL_CURRENCY_IDS } from '~~/shared/utils/typicalCurrencies'
import { isChartIntervalSetting, type ChartIntervalSetting } from '~/utils/chartInterval'

const RANGE_MODES: RangeMode[] = ['24h', '3d', '7d', '30d', '90d', 'all']

function asQueryString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function isExchangeType(value: string): value is ExchangeType {
  return (EXCHANGE_TYPES as string[]).includes(value)
}

function isRangeMode(value: string): value is RangeMode {
  return (RANGE_MODES as string[]).includes(value)
}

function isHardcoreLeague(name: string): boolean {
  return /^hc\b|^hardcore\b/i.test(name)
}

export function useCurrencyDetail() {
  const { t } = useI18n()
  const route = useRoute()
  const router = useRouter()

  const currencyId = computed(() => {
    const raw = route.params.id
    return Array.isArray(raw) ? (raw[0] ?? '') : String(raw ?? '')
  })

  const queryType = asQueryString(route.query.type)
  const queryRange = asQueryString(route.query.range)
  const queryInterval = asQueryString(route.query.interval)
  const league = ref(asQueryString(route.query.league))
  const type = ref<ExchangeType>(isExchangeType(queryType) ? queryType : 'Currency')
  const queryTarget = asQueryString(route.query.target)
  const currentTargetId = ref(queryTarget || DEFAULT_TARGET_ID)
  const preferredTypicalTargetId = ref<string>(DEFAULT_TARGET_ID)
  const targetId = computed<string>({
    get: () => currentTargetId.value,
    set: (value) => {
      currentTargetId.value = value
      if (value) saveTargetSelection(type.value, value)
    }
  })

  onMounted(() => {
    const preference = loadTargetPreference()
    preferredTypicalTargetId.value = preference.typicalTargetId
    if (!queryTarget) currentTargetId.value = resolvePreferredTargetId(preference, type.value)
  })
  const range = ref<RangeMode>(isRangeMode(queryRange) ? queryRange : '7d')
  const invert = ref(false)
  const interval = ref<ChartIntervalSetting>(isChartIntervalSetting(queryInterval) ? queryInterval : 'auto')
  const indicators = ref<ChartIndicator[]>(parseIndicators(route.query.indicators))

  function syncQuery() {
    if (!import.meta.client) return
    router.replace({
      query: {
        league: league.value,
        type: type.value,
        target: targetId.value,
        range: range.value,
        ...(interval.value === 'auto' ? {} : { interval: interval.value }),
        ...(indicators.value.length ? { indicators: serializeIndicators(indicators.value) } : {})
      }
    })
  }

  watch([league, type, targetId, range, interval, indicators], syncQuery)

  const { demoMode, demoAvailable, demoSeed, demoBuild } = useDemoMode()
  const { exchangeProvider } = useAppFeatures()
  const leaguesQuery = useLeagues()
  watchEffect(() => {
    if (league.value) return
    const leagues = leaguesQuery.data.value
    if (!leagues?.length) return
    const current = leagues.filter(l => l.isCurrent)
    const preferred = current.find(l => !isHardcoreLeague(l.name))
      ?? current[0]
      ?? leagues.find(l => l.name.toLowerCase() === 'standard')
      ?? leagues[0]
    league.value = preferred?.name ?? ''
  })

  const exchangeQuery = useExchange(league, type)
  const exchangeData = computed(() => exchangeQuery.data.value)
  const provider = computed(() => exchangeData.value?.provider ?? exchangeProvider.value)
  const isTrackedType = computed(() => type.value === TRACKED_ITEMS_TYPE)
  const dataSourceName = computed(() => isTrackedType.value ? TRACKED_ITEMS_SOURCE_NAME : provider.value)
  const lines = computed<ResolvedLine[]>(() => exchangeData.value ? resolveLines(exchangeData.value) : [])

  const lineById = computed(() => {
    const map = new Map<string, ResolvedLine>()
    for (const l of lines.value) map.set(l.id, l)
    return map
  })

  const currencyLine = computed(() => lineById.value.get(currencyId.value))
  const referenceLines = computed(() => {
    const data = exchangeData.value
    if (!data || data.type !== type.value || data.league !== league.value) return []
    return resolveTypicalCurrencyLines(data)
  })
  const referenceLineById = computed(() => {
    const map = new Map<string, ResolvedLine>()
    for (const line of referenceLines.value) map.set(line.id, line)
    return map
  })
  const targetLine = computed(() =>
    lineById.value.get(targetId.value) ?? referenceLineById.value.get(targetId.value)
  )

  watchEffect(() => {
    const list = lines.value
    if (!list.length) return
    if (
      targetId.value
      && targetId.value !== currencyId.value
      && (lineById.value.has(targetId.value) || referenceLineById.value.has(targetId.value))
    ) return
    const candidates = [...list, ...referenceLines.value].filter(l => l.id !== currencyId.value)
    const fallback = [preferredTypicalTargetId.value, DEFAULT_TARGET_ID, ...TYPICAL_CURRENCY_IDS]
      .map(id => candidates.find(l => l.id === id))
      .find((line): line is ResolvedLine => Boolean(line))
      ?? candidates[0]
    if (fallback) currentTargetId.value = fallback.id
  })

  const targetOptions = computed(() => {
    const typicalLines = TYPICAL_CURRENCY_IDS
      .map(id => lineById.value.get(id) ?? referenceLineById.value.get(id))
      .filter((line): line is ResolvedLine => Boolean(line))
    const isSelectable = (line: ResolvedLine) => line.id !== currencyId.value || line.id === targetId.value
    const categoryLabel = t(`categories.${type.value}`)
    return buildTargetOptionGroups({
      typicalLines,
      categoryLines: lines.value,
      categoryLabel,
      typicalLabel: t('targetGroups.typical'),
      categoryItemsLabel: t('targetGroups.category', { category: categoryLabel }),
      isSelectable
    })
  })

  const historyIds = computed(() => Array.from(new Set([currencyId.value, targetId.value].filter(Boolean))))
  const externalSparkline = computed(() => usesExternalSparkline(range.value, type.value))
  const historyMetaOnly = externalSparkline
  const historySince = computed(() => {
    const ms = rangeToMs(range.value)
    return ms === null ? undefined : Date.now() - ms
  })
  const historyQuery = useHistory({
    league,
    type,
    target: targetId,
    ids: historyIds,
    since: historySince,
    metaOnly: historyMetaOnly,
    demo: demoMode,
    demoSeed,
    demoExchange: exchangeQuery.data,
    enabled: computed(() => Boolean(league.value) && Boolean(currencyId.value) && Boolean(targetId.value))
  })

  const rangeOptions = computed(() => {
    const snapCount = historyQuery.data.value?.snapshotCount ?? 0
    const hasHistory = snapCount >= 2
    const summary = hasHistory ? t('common.points', { count: snapCount }) : t('common.noSnapshotsYet')
    return [
      { label: t('ranges.24h', { summary }), value: '24h' as RangeMode, disabled: !hasHistory },
      { label: t('ranges.3d', { summary }), value: '3d' as RangeMode, disabled: !hasHistory },
      isTrackedType.value
        ? { label: t('ranges.7dSnapshots', { summary }), value: '7d' as RangeMode, disabled: !hasHistory }
        : demoBuild
          ? { label: t('demoBuild.range7d'), value: '7d' as RangeMode }
          : { label: t('ranges.7d', { provider: provider.value }), value: '7d' as RangeMode, external: true },
      { label: t('ranges.30d', { summary }), value: '30d' as RangeMode, disabled: !hasHistory },
      { label: t('ranges.90d', { summary }), value: '90d' as RangeMode, disabled: !hasHistory },
      { label: t('ranges.all', { count: snapCount }), value: 'all' as RangeMode, disabled: !hasHistory }
    ]
  })

  const baseSeries = computed<CurrencySeries | null>(() => {
    const coin = currencyLine.value
    const target = targetLine.value
    if (!coin || !target) return null
    const hist = historyQuery.currentData.value?.points ?? {}
    const points = externalSparkline.value ? [] : (hist[coin.id] ?? [])
    const volumePoints = externalSparkline.value ? [] : (historyQuery.currentData.value?.volumes?.[coin.id] ?? [])
    return buildSeriesWithTargetSparkline(coin, target, points, volumePoints)
  })

  const series = computed<CurrencySeries[]>(() => {
    const built = baseSeries.value
    if (!built) return []
    return [invert.value ? invertCurrencySeries(built) : built]
  })

  const detailSeries = computed(() => series.value[0] ?? null)
  const rangeMini = computed(() => detailSeries.value ? seriesForRange(detailSeries.value, range.value) : null)
  const rangeChange = computed(() => rangeMini.value?.change)
  const rangeSparkline = computed(() => rangeMini.value?.sparkline)

  const rateInTarget = computed<number | null>(() => {
    const coin = currencyLine.value
    const target = targetLine.value
    if (!coin || !target) return null
    return toTarget(coin.primaryValue, target.primaryValue)
  })

  const inverseRate = computed<number | null>(() => {
    const rate = rateInTarget.value
    return rate !== null && rate > 0 ? 1 / rate : null
  })

  const targetName = computed(() => targetLine.value?.name || targetId.value || t('common.target'))
  const primaryCurrencyName = computed(() => {
    const primary = exchangeData.value?.core.primary
    if (!primary) return null
    return lineById.value.get(primary)?.name ?? referenceLineById.value.get(primary)?.name ?? primary
  })

  const sparklineWindowHours = computed(() => exchangeData.value?.sparklineWindowHours ?? 168)
  const loading = computed(() =>
    exchangeQuery.isLoading.value
    || ((!externalSparkline.value || demoMode.value) && historyQuery.isDataLoading.value)
  )
  const notFound = computed(() => !exchangeQuery.isLoading.value && !exchangeQuery.isError.value && Boolean(exchangeData.value) && !currencyLine.value)

  return {
    currencyId,
    league,
    type,
    targetId,
    range,
    invert,
    interval,
    indicators,
    demoMode,
    demoAvailable,
    exchangeQuery,
    historyQuery,
    historySince,
    exchangeData,
    lines,
    lineById,
    currencyLine,
    targetLine,
    targetName,
    targetOptions,
    rangeOptions,
    historyIds,
    series,
    detailSeries,
    rangeChange,
    rangeSparkline,
    rateInTarget,
    inverseRate,
    primaryCurrencyName,
    provider,
    isTrackedType,
    dataSourceName,
    sparklineWindowHours,
    loading,
    notFound
  }
}
