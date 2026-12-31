import type { CurrencySeries, ExchangeType } from '~~/shared/types/poe'
import { EXTREME_VALUE_IDS, TRACKED_ITEMS_SOURCE_NAME, TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { TYPICAL_CURRENCY_IDS, TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'
import { useAppFeatures } from '~/composables/useAppFeatures'
import { useDashboardCards } from '~/composables/useDashboardCards'
import { useDashboardHistory } from '~/composables/useDashboardHistory'
import { useDashboardMovers } from '~/composables/useDashboardMovers'
import { useDashboardPrices } from '~/composables/useDashboardPrices'
import { useDashboardSelection } from '~/composables/useDashboardSelection'
import { chartRangeOf, useDashboardSettings, type RangeMode } from '~/composables/useDashboardSettings'
import { useDemoMode } from '~/composables/useDemoMode'
import { useLayoutPreferences } from '~/composables/useLayoutPreferences'
import { useGggStability } from '~/composables/usePoeApi'
import { ALL_CATEGORIES, dashboardItemTypes, historyAsSparkline, sparklineAsHistory, type DashboardScope } from '~/utils/dashboardItems'
import { priceSourceName, pricesAsOf } from '~/utils/priceSource'
import { buildSeriesWithTargetSparkline, buildTargetOptionGroups, invertCurrencySeries, normalizeTargetAmount, scaleCurrencySeries, type ResolvedLine } from '~/utils/rates'
import { compareByLabel } from '~/utils/sort'
import { buildTradeRecommendation } from '~/utils/tradeRecommendation'

/** Prices this far apart flatten each other on one linear axis. */
const WIDE_PRICE_SPREAD = 100
const FALLBACK_SPARKLINE_POINTS = 8

/** State of the dashboard: connects the `useDashboard...` composables and derives what the page shows. */
export function useCurrencyDashboard() {
  const { t, locale } = useI18n()
  const settings = useDashboardSettings()
  const {
    league,
    type,
    allCategories,
    allSelection,
    allCards,
    range: storedRange,
    logScale,
    percentView,
    invertRate,
    chartInterval,
    settingsLoaded,
    typicalTargetId,
    targetAmount: storedTargetAmount
  } = settings
  const range = computed<RangeMode>({
    get: () => chartRangeOf(storedRange.value),
    set: (value) => { storedRange.value = value }
  })

  const { demoMode, demoAvailable, demoBuild } = useDemoMode()
  const { isAvailableType, primaryOptions, otherOptions } = useCategoryOptions()
  const { loaded: appFeaturesLoaded, exchangeProvider, gggExchangeEnabled } = useAppFeatures()
  const { leaguesQuery, leagueOptions } = useLeagueSelection(league, settingsLoaded)

  const scope = computed<DashboardScope>({
    get: () => allCategories.value ? ALL_CATEGORIES : type.value,
    set: (value) => {
      allCategories.value = value === ALL_CATEGORIES
      if (value !== ALL_CATEGORIES) type.value = value
    }
  })
  /** Category of the main queries; with all categories `Currency` provides the target and the snapshot info. */
  const baseType = computed<ExchangeType>(() => allCategories.value ? 'Currency' : type.value)
  const visibleItems = computed(() => allSelection.value.filter(item => isAvailableType(item.type)))
  const visibleCards = computed(() => allCards.value.filter(item => isAvailableType(item.type)))
  const extraTypes = computed<ExchangeType[]>(() => allCategories.value
    ? dashboardItemTypes(visibleItems.value, visibleCards.value).filter(value => value !== baseType.value)
    : [])

  const recording = useRecording()
  const isExternal = (value: ExchangeType) => recording.isExternalRange(range.value, league.value, value)
  /** Source of the chart: the provider's 7 day trend or own snapshots; other lines are converted to its form. */
  const externalSparkline = computed(() => isExternal(baseType.value))

  const prices = useDashboardPrices(settings, { baseType, extraTypes, externalSparkline })
  const { exchangeQuery, exchangeData, exchangeFetching, extraExchanges, loadingTypes, failedTypes, lines, lineById, referenceLineById, targetId, targetLine, targetFor } = prices
  const provider = computed(() => priceSourceName(exchangeData.value, exchangeProvider.value))
  const isTrackedType = computed(() => baseType.value === TRACKED_ITEMS_TYPE)
  const dataSourceName = computed(() => isTrackedType.value ? TRACKED_ITEMS_SOURCE_NAME : provider.value)
  const sparklineWindowHours = computed(() => exchangeData.value?.sparklineWindowHours ?? 168)

  const selection = useDashboardSelection(settings, { baseType, visibleItems, visibleCards, lines })
  const { selectedIds, statCurrencyIds, availableIdSet, selectedExistingIds, picker, cardPicker, typeOf, selectDefaults, clearSelection, toggleCurrency } = selection

  const currencyOptions = computed(() =>
    lines.value
      .map(l => ({
        label: l.name,
        value: l.id,
        avatar: l.image ? { src: l.image, alt: l.name } : undefined,
        description: l.baseType ?? l.category
      }))
      .sort(compareByLabel)
  )

  const typicalTargetLines = computed(() =>
    TYPICAL_CURRENCY_IDS
      .map(id => lineById.value.get(id) ?? referenceLineById.value.get(id))
      .filter((line): line is ResolvedLine => Boolean(line))
  )

  const targetOptions = computed(() => buildTargetOptionGroups({
    typicalLines: typicalTargetLines.value,
    categoryLines: allCategories.value ? [] : lines.value,
    categoryLabel: formatTypeLabel(type.value),
    typicalLabel: t('targetGroups.typical'),
    categoryItemsLabel: t('targetGroups.category', { category: formatTypeLabel(type.value) })
  }))

  const typeOptions = computed<Array<Array<{ label: string, value?: DashboardScope, type?: 'label' }>>>(() => [
    [
      { type: 'label', label: t('targetGroups.primary') },
      { label: t('dashboard.allCategories'), value: ALL_CATEGORIES as DashboardScope },
      ...primaryOptions.value
    ],
    [{ type: 'label', label: t('targetGroups.otherCategories') }, ...otherOptions.value]
  ])

  watchEffect(() => {
    if (!appFeaturesLoaded.value) return
    if (!isAvailableType(type.value)) type.value = 'Currency'
  })

  const { historySince, historyQuery, historyFor, historyLoading, itemHistoryLoading } = useDashboardHistory(settings, {
    baseType,
    range,
    visibleItems,
    visibleCards,
    externalSparkline,
    isExternal,
    prices,
    selection
  })

  const { notRecorded, rangeOptions } = useChartRangeOptions({
    league,
    type: baseType,
    range,
    provider,
    snapshotCount: () => historyQuery.data.value?.snapshotCount ?? 0
  })

  watchEffect(() => {
    const history = historyQuery.data.value
    if (!history) return
    if (history.league !== league.value || history.type !== baseType.value || history.target !== targetId.value) return
    if (range.value === '7d' || history.snapshotCount >= 2) return
    range.value = '7d'
  })

  const targetAmount = computed<number>({
    get: () => normalizeTargetAmount(storedTargetAmount.value) ?? 1,
    set: (value) => {
      storedTargetAmount.value = normalizeTargetAmount(value) ?? 1
    }
  })
  const rateAmount = computed(() => invertRate.value ? targetAmount.value : 1)

  function convertRate(value: number | null | undefined): number | null {
    if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return null
    return invertRate.value ? 1 / value : value
  }

  function applyRateMode(series: ReturnType<typeof buildSeriesWithTargetSparkline>) {
    if (!series) return null
    const scaled = scaleCurrencySeries(series, 1 / rateAmount.value)
    return invertRate.value ? invertCurrencySeries(scaled) : scaled
  }

  const sparklinePoints = computed(() => Math.max(0, ...lines.value.map(line => line.sparkline.length)) || FALLBACK_SPARKLINE_POINTS)

  function buildDisplaySeriesFor(line: ResolvedLine): CurrencySeries | null {
    const target = targetFor(line)
    if (!target) return null
    const external = isExternal(line.type)
    const history = external ? undefined : historyFor(line)
    const points = history?.points[line.id] ?? []
    // Tracked items only know listing counts, which do not belong into a chart of traded volumes.
    const countsListings = allCategories.value && line.type === TRACKED_ITEMS_TYPE
    const volumePoints = countsListings ? [] : (history?.volumes?.[line.id] ?? [])
    // Use both coin+target sparkline percent series to reconstruct absolute
    // values per point, then compute the cross-rate (sparkline is % change, not price).
    const series = applyRateMode(buildSeriesWithTargetSparkline(line, target, points, volumePoints, external))
    if (!series || external === externalSparkline.value) return series
    if (external) return { ...series, history: sparklineAsHistory(series.sparkline, sparklineWindowHours.value) }
    return { ...series, sparkline: historyAsSparkline(series.history, sparklinePoints.value, sparklineWindowHours.value) }
  }

  const displaySeries = computed(() => {
    const target = targetLine.value
    if (!target) return []
    const out: CurrencySeries[] = []
    for (const id of selectedExistingIds.value) {
      const line = lineById.value.get(id)
      if (!line) continue
      const series = buildDisplaySeriesFor(line)
      if (series) out.push(series)
    }
    // Keep target out of chart unless explicitly selected (it would be a flat 1.0 line).
    return out
  })

  const targetName = computed(() => targetLine.value?.name || (allCategories.value ? TYPICAL_CURRENCY_META[typicalTargetId.value].name : targetId.value) || t('common.target'))
  const tradeRecommendation = computed(() => buildTradeRecommendation(displaySeries.value, {
    invertRate: invertRate.value,
    target: {
      id: targetId.value,
      name: targetName.value,
      image: targetLine.value?.image,
      amount: rateAmount.value
    }
  }))
  const {
    movers,
    liquidOnly: moversLiquidOnly,
    hideOutliers: moversHideOutliers,
    outlierCheck: moversOutlierCheck,
    window: moversWindow,
    loading: moversLoading
  } = useDashboardMovers(settings, { range, prices, externalSparkline, notRecorded, rateAmount, convertRate, applyRateMode, isAvailableType })

  const { isHidden } = useLayoutPreferences()
  const stabilityEnabled = computed(() => gggExchangeEnabled.value && !demoBuild && !isHidden('dashboard', 'stability'))
  const stabilityQuery = useGggStability(league, stabilityEnabled)
  const stability = computed(() => stabilityEnabled.value ? stabilityQuery.currentData.value ?? null : null)

  const stats = useDashboardCards({ ids: statCurrencyIds, allCategories, invertRate, prices, targetName, rateAmount, convertRate, seriesFor: buildDisplaySeriesFor })

  const primaryCurrencyName = computed(() => {
    const primary = exchangeData.value?.core.primary
    if (!primary) return null
    return lineById.value.get(primary)?.name ?? referenceLineById.value.get(primary)?.name ?? primary
  })
  const displayUnit = computed(() => invertRate.value ? t('common.selectedCurrency') : targetName.value)
  /** Oldest prices of the shown categories. */
  const lastUpdated = computed(() => {
    const times = [exchangeData.value, ...Object.values(extraExchanges.value)]
      .map(data => data ? pricesAsOf(data) : undefined)
      .filter((value): value is number => Boolean(value))
    if (!times.length) return null
    const ts = Math.min(...times)
    return new Date(ts).toLocaleString(locale.value)
  })

  const isEmptyPayload = computed(() => {
    const d = exchangeData.value
    if (!d) return false
    return (d.lines?.length ?? 0) === 0
  })

  const rateLimitHint = computed(() => {
    const err = exchangeQuery.error.value as { statusCode?: number, statusMessage?: string, message?: string } | null
    if (!err) return null
    const status = err.statusCode
    if (status === 429) return t('errors.rateLimit', { provider: dataSourceName.value })
    return err.statusMessage || err.message || t('errors.loadFailed')
  })

  const showRateLimitBanner = computed(() => {
    const err = exchangeQuery.error.value as { statusCode?: number } | null
    return err?.statusCode === 429
  })

  const extremeSelected = computed(() => selectedExistingIds.value.filter(id => EXTREME_VALUE_IDS.has(id)))
  const sourceNote = computed(() => {
    if (!allCategories.value) return type.value === TRACKED_ITEMS_TYPE ? t('market.sourceNoteTracked') : null
    const notes: string[] = []
    const converted = displaySeries.value.filter(series => Boolean(series.external) !== externalSparkline.value)
    if (converted.length) {
      const names = converted.map(series => series.name).join(', ')
      notes.push(externalSparkline.value ? t('dashboard.ownSnapshots', { names }) : t('dashboard.providerTrend', { names, provider: exchangeProvider.value }))
    }
    if (!itemHistoryLoading.value) {
      const missing = displaySeries.value.filter(series => !series.external && !series.history.length)
      if (missing.length) notes.push(t('dashboard.noHistory', { names: missing.map(series => series.name).join(', ') }))
    }
    return notes.length ? notes.join(' ') : null
  })
  const wideSpread = computed(() => {
    if (!allCategories.value || new Set(displaySeries.value.map(series => series.type)).size < 2) return false
    const values = displaySeries.value.map(series => series.primaryValue).filter(value => value > 0)
    return Math.max(...values) / Math.min(...values) >= WIDE_PRICE_SPREAD
  })

  const chartLoading = computed(() => exchangeQuery.isLoading.value || historyLoading.value)

  function formatTypeLabel(exchangeType: ExchangeType): string {
    return t(`categories.${exchangeType}`)
  }

  return {
    // settings/state
    league,
    scope,
    allCategories,
    targetId,
    targetAmount,
    rateAmount,
    selectedIds,
    range,
    logScale,
    percentView,
    invertRate,
    chartInterval,
    statCurrencyIds,
    demoMode,
    demoAvailable,
    // queries
    leaguesQuery,
    historySince,
    exchangeQuery,
    historyQuery,
    // derived
    lineById,
    targetLine,
    targetName,
    primaryCurrencyName,
    displayUnit,
    provider,
    sparklineWindowHours,
    availableIdSet,
    currencyOptions,
    targetOptions,
    leagueOptions,
    typeOptions,
    rangeOptions,
    displaySeries,
    tradeRecommendation,
    stability,
    movers,
    moversLiquidOnly,
    moversHideOutliers,
    moversOutlierCheck,
    moversWindow,
    moversLoading,
    lastUpdated,
    isEmptyPayload,
    rateLimitHint,
    showRateLimitBanner,
    stats,
    extremeSelected,
    sourceNote,
    isTrackedType,
    wideSpread,
    externalSparkline,
    chartLoading,
    exchangeFetching,
    loadingTypes,
    failedTypes,
    visibleItems,
    visibleCards,
    picker,
    cardPicker,
    typeOf,
    // actions
    selectDefaults,
    clearSelection,
    toggleCurrency
  }
}
