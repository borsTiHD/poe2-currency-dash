import { priceSourceName, pricesAsOf } from '~/utils/priceSource'
import type { CurrencySeries, ExchangeApiResponse, ExchangeType, HistoryApiResponse } from '~~/shared/types/poe'
import { DEFAULT_CURRENCY_IDS, DEFAULT_TARGET_ID, EXCHANGE_TYPES, EXTREME_VALUE_IDS, TRACKED_ITEMS_SOURCE_NAME, TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { priceConversion, type PriceConversion } from '~~/shared/utils/priceOrigin'
import { buildSeriesWithTargetSparkline, buildTargetOptionGroups, formatRate, formatRateDisplay, formatTargetAmount, invertCurrencySeries, normalizeTargetAmount, rangeToMs, resolveLines, resolveTypicalCurrencyLines, scaleCurrencySeries, seriesForRange, toTargetAmount, type ResolvedLine } from '~/utils/rates'
import { useCurrencyReference, useExchange, useExchanges, useGggStability, useGggVolumes, useHistories, useHistory, useLeagues, useMarket, useMovers } from '~/composables/usePoeApi'
import demoFixtureIndex from '~/demo/fixture/index.json'
import { chartRangeOf, isTypicalCurrencyId, useDashboardSettings, type RangeMode } from '~/composables/useDashboardSettings'
import { HISTORY_BASE_RESOLUTION_MINUTES } from '~/utils/chartInterval'
import { useDemoMode } from '~/composables/useDemoMode'
import { useAppFeatures } from '~/composables/useAppFeatures'
import { useItemPicker } from '~/composables/useItemPicker'
import { useLayoutPreferences } from '~/composables/useLayoutPreferences'
import { compareByLabel, compareText } from '~/utils/sort'
import { TYPICAL_CURRENCY_IDS, TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'
import { buildTradeRecommendation } from '~/utils/tradeRecommendation'
import { rankMovers, snapshotChange, type MoversResult } from '~/utils/movers'
import { availableMarketCategories, buildMarketRowsFromOverview, rankMarketMovers } from '~/utils/marketTable'
import {
  ALL_CATEGORIES,
  DEFAULT_DASHBOARD_ITEMS,
  MAX_DASHBOARD_CATEGORIES,
  MAX_DASHBOARD_ITEMS,
  dashboardItemTypes,
  historyAsSparkline,
  sparklineAsHistory,
  selectDashboardItems,
  type DashboardItem,
  type DashboardScope
} from '~/utils/dashboardItems'

/** Prices this far apart flatten each other on one linear axis. */
const WIDE_PRICE_SPREAD = 100
const FALLBACK_SPARKLINE_POINTS = 8

export function useCurrencyDashboard() {
  const { t, locale } = useI18n()
  const {
    league,
    type,
    allCategories,
    allSelection,
    allCards,
    targetId: categoryTargetId,
    selectedIds: categorySelectedIds,
    range: storedRange,
    logScale,
    percentView,
    invertRate,
    chartInterval,
    statCurrencyIds: categoryCardIds,
    settingsLoaded,
    typicalTargetId,
    targetAmount: storedTargetAmount,
    targetIdByType,
    setCategoryTargetFallback,
    clearCategoryTarget,
    selectedIdsByType,
    statCurrencyIdsByType
  } = useDashboardSettings()
  const range = computed<RangeMode>({
    get: () => chartRangeOf(storedRange.value),
    set: (value) => { storedRange.value = value }
  })

  const { demoMode, demoAvailable, demoSeed, demoBuild } = useDemoMode()
  const demoTypes = demoBuild ? new Set<string>(demoFixtureIndex.types) : null
  const isAvailableType = (value: ExchangeType) => !demoTypes || value === TRACKED_ITEMS_TYPE || demoTypes.has(value)
  const { tradeEnabled, loaded: appFeaturesLoaded, exchangeProvider, gggExchangeEnabled } = useAppFeatures()
  const toast = useToast()
  const leaguesQuery = useLeagues()

  const isUsableType = (value: ExchangeType) => isAvailableType(value) && (value !== TRACKED_ITEMS_TYPE || tradeEnabled.value)
  const scope = computed<DashboardScope>({
    get: () => allCategories.value ? ALL_CATEGORIES : type.value,
    set: (value) => {
      allCategories.value = value === ALL_CATEGORIES
      if (value !== ALL_CATEGORIES) type.value = value
    }
  })
  /** Category of the main queries; with all categories `Currency` provides the target and the snapshot info. */
  const baseType = computed<ExchangeType>(() => allCategories.value ? 'Currency' : type.value)
  const visibleItems = computed(() => allSelection.value.filter(item => isUsableType(item.type)))
  const visibleCards = computed(() => allCards.value.filter(item => isUsableType(item.type)))
  const extraTypes = computed<ExchangeType[]>(() => allCategories.value
    ? dashboardItemTypes(visibleItems.value, visibleCards.value).filter(value => value !== baseType.value)
    : [])

  const exchangeQuery = useExchange(league, baseType)
  const extraResults = useExchanges(league, extraTypes)
  const extraExchanges = computed(() => {
    const out: Partial<Record<ExchangeType, ExchangeApiResponse>> = {}
    extraTypes.value.forEach((extraType, index) => {
      const data = extraResults.value[index]?.data as ExchangeApiResponse | undefined
      if (data && data.league === league.value && data.type === extraType) out[extraType] = data
    })
    return out
  })
  const loadingTypes = computed(() => new Set<ExchangeType>([
    ...(exchangeQuery.isLoading.value ? [baseType.value] : []),
    ...extraTypes.value.filter((_, index) => extraResults.value[index]?.isLoading)
  ]))

  const currentLeague = computed(() => {
    const leagues = leaguesQuery.data.value ?? []
    const current = leagues.filter(l => l.isCurrent)
    return current.find(l => !/^hc\b|^hardcore\b/i.test(l.name)) ?? current[0]
  })

  // Preselect the current league (poe2scout `IsCurrent`) once leagues are loaded;
  // a saved league is kept as long as the provider still serves it.
  // Wait for localStorage restore on client so we don't override a saved league.
  watchEffect(() => {
    if (!settingsLoaded.value) return
    const leagues = leaguesQuery.data.value
    if (!leagues?.length) return
    if (league.value && leagues.some(l => l.name === league.value)) return
    const preferred = currentLeague.value
      ?? leagues.find(l => l.name.toLowerCase() === 'standard')
      ?? leagues[0]
    league.value = preferred?.name ?? ''
  })

  const exchangeData = computed(() => exchangeQuery.data.value)
  const provider = computed(() => priceSourceName(exchangeData.value, exchangeProvider.value))
  const isTrackedType = computed(() => baseType.value === TRACKED_ITEMS_TYPE)
  const dataSourceName = computed(() => isTrackedType.value ? TRACKED_ITEMS_SOURCE_NAME : provider.value)
  const sparklineWindowHours = computed(() => exchangeData.value?.sparklineWindowHours ?? 168)
  const recording = useRecording()
  const isExternal = (value: ExchangeType) => recording.isExternalRange(range.value, league.value, value)
  /** Source of the chart: the provider's 7 day trend or own snapshots; other lines are converted to its form. */
  const externalSparkline = computed(() => isExternal(baseType.value))
  const currencyReference = useCurrencyReference(league, baseType, externalSparkline)
  const lines = computed<ResolvedLine[]>(() => {
    const data = exchangeData.value
    const base = data && data.type === baseType.value && data.league === league.value ? resolveLines(data, currencyReference.value) : []
    return allCategories.value ? [...base, ...Object.values(extraExchanges.value).flatMap(extra => resolveLines(extra, base.length ? data : undefined))] : base
  })

  const lineById = computed(() => {
    const map = new Map<string, ResolvedLine>()
    for (const l of lines.value) if (!map.has(l.id)) map.set(l.id, l)
    return map
  })

  const referenceLines = computed(() => {
    const data = exchangeData.value
    if (data && data.type === baseType.value && data.league === league.value) return resolveTypicalCurrencyLines(data, currencyReference.value)
    return resolveTypicalCurrencyLines(Object.values(extraExchanges.value)[0])
  })
  const referenceLineById = computed(() => {
    const map = new Map<string, ResolvedLine>()
    for (const line of referenceLines.value) map.set(line.id, line)
    return map
  })
  const targetId = computed<string>({
    get: () => allCategories.value ? typicalTargetId.value : categoryTargetId.value,
    set: (value) => {
      if (!allCategories.value) categoryTargetId.value = value
      else if (isTypicalCurrencyId(value)) typicalTargetId.value = value
    }
  })
  const targetLine = computed(() =>
    lineById.value.get(targetId.value) ?? referenceLineById.value.get(targetId.value)
  )

  /** Target price in the reference unit of a line's own category, with the 7 day trend of the currency line. */
  const targetByType = computed(() => {
    const out: Partial<Record<ExchangeType, ResolvedLine>> = {}
    const target = targetLine.value
    if (!target) return out
    for (const [extraType, data] of Object.entries(extraExchanges.value) as Array<[ExchangeType, ExchangeApiResponse]>) {
      const reference = resolveTypicalCurrencyLines(data).find(line => line.id === target.id)
      if (reference) out[extraType] = { ...target, primaryValue: reference.primaryValue }
    }
    return out
  })
  const targetFor = (line: ResolvedLine) => targetByType.value[line.type] ?? targetLine.value

  watchEffect(() => {
    if (!settingsLoaded.value || allCategories.value) return
    const list = lines.value
    if (!list.length) return
    if (lineById.value.has(targetId.value) || referenceLineById.value.has(targetId.value)) return
    const findLine = (id: string) => lineById.value.get(id) ?? referenceLineById.value.get(id)
    if (targetIdByType.value[type.value] && findLine(typicalTargetId.value)) {
      clearCategoryTarget()
      return
    }
    const fallback = [typicalTargetId.value, DEFAULT_TARGET_ID, ...TYPICAL_CURRENCY_IDS]
      .map(findLine)
      .find((line): line is ResolvedLine => Boolean(line))
      ?? list[0]
    if (fallback) setCategoryTargetFallback(fallback.id)
  })

  function defaultSelectionIds(forType: ExchangeType, list: ResolvedLine[]): string[] {
    if (forType === 'Currency') {
      const available = new Set(list.map(l => l.id))
      const defaults = DEFAULT_CURRENCY_IDS.filter(id => available.has(id))
      if (defaults.length) return defaults
    }
    return list.slice(0, 6).map(l => l.id)
  }

  function defaultStatCurrencyIds(forType: ExchangeType, list: ResolvedLine[]): string[] {
    if (forType === 'Currency') {
      const available = new Set(list.map(l => l.id))
      const defaults = ['divine', 'exalted', 'chaos'].filter(id => available.has(id))
      if (defaults.length) return defaults
    }
    return list.slice(0, 3).map(l => l.id)
  }

  watchEffect(() => {
    if (!settingsLoaded.value || allCategories.value) return
    const list = lines.value
    if (!list.length) return
    const currentType = type.value
    const saved = selectedIdsByType.value[currentType]
    if (saved === undefined) {
      selectedIdsByType.value = {
        ...selectedIdsByType.value,
        [currentType]: defaultSelectionIds(currentType, list)
      }
      return
    }
    if (!saved.length) return
    const available = new Set(list.map(l => l.id))
    const filtered = saved.filter(id => available.has(id))
    if (filtered.length === saved.length) return
    selectedIdsByType.value = {
      ...selectedIdsByType.value,
      [currentType]: filtered.length ? filtered : defaultSelectionIds(currentType, list)
    }
  })

  watchEffect(() => {
    if (!settingsLoaded.value || allCategories.value) return
    const list = lines.value
    if (!list.length) return
    const currentType = type.value
    const saved = statCurrencyIdsByType.value[currentType]
    if (saved === undefined) {
      statCurrencyIdsByType.value = {
        ...statCurrencyIdsByType.value,
        [currentType]: defaultStatCurrencyIds(currentType, list)
      }
      return
    }
    if (!saved.length) return
    const available = new Set(list.map(l => l.id))
    const filtered = saved.filter(id => available.has(id))
    if (filtered.length === saved.length) return
    statCurrencyIdsByType.value = {
      ...statCurrencyIdsByType.value,
      [currentType]: filtered.length ? filtered : defaultStatCurrencyIds(currentType, list)
    }
  })

  // All categories: the picker offers the filterable search, the cards always search everything.
  const picker = useItemPicker(league)
  const cardPicker = useItemPicker(league)
  const itemById = computed(() => {
    const map = new Map<string, DashboardItem>()
    const add = (item: DashboardItem) => {
      if (!map.has(item.id)) map.set(item.id, item)
    }
    for (const item of [...allSelection.value, ...allCards.value]) add(item)
    for (const line of lines.value) add({ type: line.type, id: line.id, name: line.name, image: line.image })
    for (const option of [...picker.options.value, ...cardPicker.options.value]) {
      add({ type: option.itemType, id: option.itemId, name: option.label, image: option.image })
    }
    return map
  })
  const typeOf = (id: string): ExchangeType => allCategories.value ? itemById.value.get(id)?.type ?? baseType.value : type.value

  function selectItems(list: Ref<DashboardItem[]>, ids: string[], others: DashboardItem[]) {
    const { items, limit } = selectDashboardItems(list.value, ids, id => itemById.value.get(id), others)
    list.value = items
    if (!limit) return
    toast.add({
      title: limit === 'limitItems'
        ? t('dashboard.limitItems', { max: MAX_DASHBOARD_ITEMS })
        : t('dashboard.limitCategories', { max: MAX_DASHBOARD_CATEGORIES }),
      color: 'warning',
      icon: 'i-lucide-triangle-alert'
    })
  }
  const selectedIds = computed<string[]>({
    get: () => allCategories.value ? visibleItems.value.map(item => item.id) : categorySelectedIds.value,
    set: (ids) => {
      if (allCategories.value) selectItems(allSelection, ids, allCards.value)
      else categorySelectedIds.value = ids
    }
  })
  const statCurrencyIds = computed<string[]>({
    get: () => allCategories.value ? visibleCards.value.map(item => item.id) : categoryCardIds.value,
    set: (ids) => {
      if (allCategories.value) selectItems(allCards, ids, allSelection.value)
      else categoryCardIds.value = ids
    }
  })

  const availableIdSet = computed(() => new Set(lines.value.map(l => l.id)))
  const selectedExistingIds = computed(() => selectedIds.value.filter(id => availableIdSet.value.has(id)))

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

  const leagueOptions = computed(() =>
    (leaguesQuery.data.value ?? [])
      .map(l => ({
        label: l.isCurrent ? t('common.currentLeague', { name: l.name }) : l.name,
        value: l.name
      }))
      .sort((a, b) => compareText(a.value, b.value))
  )

  const typeOptions = computed<Array<Array<{ label: string, value?: DashboardScope, type?: 'label' }>>>(() => {
    const primary = [
      { label: t('dashboard.allCategories'), value: ALL_CATEGORIES as DashboardScope },
      { label: formatTypeLabel('Currency'), value: 'Currency' as ExchangeType },
      ...(tradeEnabled.value
        ? [{ label: formatTypeLabel(TRACKED_ITEMS_TYPE), value: TRACKED_ITEMS_TYPE as ExchangeType }]
        : [])
    ]
    const others = EXCHANGE_TYPES
      .filter(t => t !== 'Currency' && t !== TRACKED_ITEMS_TYPE && isAvailableType(t))
      .map(t => ({ label: formatTypeLabel(t), value: t }))
      .sort(compareByLabel)
    const groups: Array<Array<{ label: string, value?: DashboardScope, type?: 'label' }>> = []
    if (primary.length) groups.push([{ type: 'label', label: t('targetGroups.primary') }, ...primary])
    if (others.length) groups.push([{ type: 'label', label: t('targetGroups.otherCategories') }, ...others])
    return groups
  })

  watchEffect(() => {
    if (!appFeaturesLoaded.value) return
    if (type.value === TRACKED_ITEMS_TYPE && !tradeEnabled.value) type.value = 'Currency'
    if (!isAvailableType(type.value)) type.value = 'Currency'
  })

  const usesSnapshots = computed(() => !externalSparkline.value)
  const wantsHistory = usesSnapshots

  const historyIds = computed(() => {
    if (allCategories.value) return [targetId.value]
    const ids = new Set<string>(selectedExistingIds.value)
    if (targetId.value) ids.add(targetId.value)
    for (const id of statCurrencyIds.value) {
      if (availableIdSet.value.has(id)) ids.add(id)
    }
    return Array.from(ids)
  })

  const historyMetaOnly = computed(() => allCategories.value || externalSparkline.value)
  const historySince = computed(() => {
    const ms = rangeToMs(range.value)
    return ms === null ? undefined : Date.now() - ms
  })

  const historyQuery = useHistory({
    league,
    type: baseType,
    target: targetId,
    ids: historyIds,
    since: historySince,
    metaOnly: historyMetaOnly,
    demo: demoMode,
    demoSeed,
    demoExchange: exchangeQuery.data,
    // Always fetch (when league/target known) so snapshot availability/ranges are visible.
    enabled: computed(() => Boolean(league.value) && Boolean(targetId.value))
  })

  // All categories: one history request per category that has selected items, except those on the provider trend.
  const itemIdsByType = computed(() => {
    const out: Partial<Record<ExchangeType, string[]>> = {}
    if (!allCategories.value) return out
    for (const item of [...visibleItems.value, ...visibleCards.value]) {
      if (isExternal(item.type)) continue
      const ids = out[item.type] ??= []
      if (!ids.includes(item.id)) ids.push(item.id)
    }
    return out
  })
  const itemHistoryTypes = computed(() => Object.keys(itemIdsByType.value) as ExchangeType[])
  const itemHistoryResults = useHistories({
    league,
    types: itemHistoryTypes,
    idsByType: itemIdsByType,
    target: targetId,
    since: computed(() => historySince.value ?? null),
    resolutionMinutes: ref(HISTORY_BASE_RESOLUTION_MINUTES),
    demo: demoMode,
    demoSeed,
    demoExchanges: computed(() => ({
      ...extraExchanges.value,
      ...(exchangeData.value ? { [baseType.value]: exchangeData.value } : {})
    }))
  })
  const itemHistories = computed(() => {
    const out: Partial<Record<ExchangeType, HistoryApiResponse>> = {}
    itemHistoryTypes.value.forEach((historyType, index) => {
      const data = itemHistoryResults.value[index]?.data as HistoryApiResponse | undefined
      if (data && data.league === league.value && data.type === historyType && data.target === targetId.value) out[historyType] = data
    })
    return out
  })
  const historyFor = (line: ResolvedLine) => allCategories.value ? itemHistories.value[line.type] : historyQuery.currentData.value

  const notRecorded = computed(() => !demoBuild && Boolean(league.value) && recording.isNotRecorded(league.value, baseType.value))

  watchEffect(() => {
    const history = historyQuery.data.value
    if (!history) return
    if (history.league !== league.value || history.type !== baseType.value || history.target !== targetId.value) return
    if (range.value === '7d' || history.snapshotCount >= 2) return
    range.value = '7d'
  })

  watchEffect(() => {
    if (notRecorded.value && range.value !== '7d' && !isTrackedType.value) range.value = '7d'
  })

  const rangeOptions = computed(() => {
    const snapCount = historyQuery.data.value?.snapshotCount ?? 0
    const hasHistory = snapCount >= 2 && !notRecorded.value
    const summary = notRecorded.value
      ? t('common.notRecorded')
      : hasHistory ? t('common.points', { count: snapCount }) : t('common.noSnapshotsYet')
    return [
      { label: t('ranges.24h', { summary }), value: '24h' as RangeMode, disabled: !hasHistory },
      { label: t('ranges.3d', { summary }), value: '3d' as RangeMode, disabled: !hasHistory },
      recording.isExternalRange('7d', league.value, baseType.value)
        ? { label: t('ranges.7d', { provider: provider.value }), value: '7d' as RangeMode, external: true }
        : { label: t('ranges.7dSnapshots', { summary }), value: '7d' as RangeMode, disabled: !hasHistory },
      { label: t('ranges.30d', { summary }), value: '30d' as RangeMode, disabled: !hasHistory },
      { label: t('ranges.90d', { summary }), value: '90d' as RangeMode, disabled: !hasHistory },
      { label: notRecorded.value ? t('ranges.allNotRecorded') : t('ranges.all', { count: snapCount }), value: 'all' as RangeMode, disabled: !hasHistory }
    ]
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
  const rateAmountLabel = computed(() => formatTargetAmount(rateAmount.value))
  const tradeRecommendation = computed(() => buildTradeRecommendation(displaySeries.value, {
    invertRate: invertRate.value,
    target: {
      id: targetId.value,
      name: targetName.value,
      image: targetLine.value?.image,
      amount: rateAmount.value
    }
  }))
  const { isHidden } = useLayoutPreferences()
  const moversVisible = computed(() => !isHidden('dashboard', 'movers'))
  // The provider trend has no such check, so recorded categories load the snapshots for `7d` as well.
  const moversEnabled = computed(() => moversVisible.value && !allCategories.value && (usesSnapshots.value || !notRecorded.value))
  const moversQuery = useMovers({
    league,
    type,
    range,
    demo: demoMode,
    demoSeed,
    demoExchange: exchangeQuery.data,
    enabled: moversEnabled
  })
  const moversLiquidOnly = ref(true)
  const moversHideOutliers = ref(true)
  /** Only recorded snapshots can tell brief outliers apart. */
  const moversOutlierCheck = computed(() => !demoBuild && (allCategories.value || (!demoMode.value && !notRecorded.value)))
  const gggVolumesQuery = useGggVolumes(league, computed(() => gggExchangeEnabled.value && !demoBuild && moversVisible.value && moversLiquidOnly.value))
  const stabilityEnabled = computed(() => gggExchangeEnabled.value && !demoBuild && !isHidden('dashboard', 'stability'))
  const stabilityQuery = useGggStability(league, stabilityEnabled)
  const stability = computed(() => stabilityEnabled.value ? stabilityQuery.currentData.value ?? null : null)
  const marketQuery = useMarket(league, range, computed(() => allCategories.value && settingsLoaded.value && moversVisible.value))
  const marketCategories = computed(() => availableMarketCategories(marketQuery.currentData.value?.categories).filter(category => isUsableType(category.type)))
  const marketWindow = computed(() => {
    const starts = marketCategories.value.map(category => category.startAt).filter((value): value is number => value !== null)
    const ends = marketCategories.value.map(category => category.latestAt).filter((value): value is number => value !== null)
    return starts.length && ends.length ? { from: Math.min(...starts), to: Math.max(...ends) } : null
  })
  const marketMovers = computed<MoversResult | null>(() => {
    const market = marketQuery.currentData.value
    if (!market) return null
    const types = new Set(marketCategories.value.map(category => category.type))
    const rows = buildMarketRowsFromOverview(market, { targetId: targetId.value, invert: invertRate.value, gggStats: gggVolumesQuery.currentData.value })
      .filter(row => types.has(row.type))
      .map(row => ({ ...row, rate: row.rate === null ? null : invertRate.value ? row.rate * rateAmount.value : row.rate }))
    return rankMarketMovers(rows, {
      liquidOnly: moversLiquidOnly.value,
      showOutliers: !moversHideOutliers.value,
      hint: row => [formatTypeLabel(row.type), row.hint !== row.name ? row.hint : null].filter(Boolean).join(' · ')
    })
  })
  const moversWindow = computed(() => {
    if (allCategories.value) return marketWindow.value
    if (externalSparkline.value) return null
    const data = moversQuery.currentData.value
    return data?.start && data.end ? { from: data.start.t, to: data.end.t } : null
  })
  const moversLoading = computed(() => allCategories.value
    ? marketQuery.isLoading.value || marketQuery.isPlaceholderData.value
    : exchangeQuery.isLoading.value || (usesSnapshots.value && moversEnabled.value && moversQuery.isLoading.value))
  const movers = computed<MoversResult | null>(() => {
    if (allCategories.value) return marketMovers.value
    const target = targetLine.value
    if (!target || !lines.value.length) return null
    const external = externalSparkline.value
    const data = moversQuery.currentData.value
    if (!external && !data) return null
    const unsettledIds = new Set([...(external ? [] : data?.unsettled.start ?? []), ...(data?.unsettled.end ?? [])])
    const candidates = lines.value.map((line) => {
      const rate = convertRate(toTargetAmount(line.primaryValue, target.primaryValue, rateAmount.value))
      const conversion = priceConversion(line, target)
      if (!external) return { line, rate, conversion, change: snapshotChange(data, line.id, target.id, invertRate.value) }
      const series = applyRateMode(buildSeriesWithTargetSparkline(line, target, [], [], true))
      return { line, rate, conversion, change: series ? seriesForRange(series).change : undefined }
    })
    return rankMovers(candidates, { excludeId: target.id, liquidOnly: moversLiquidOnly.value, ggg: gggVolumesQuery.currentData.value, unsettledIds, showOutliers: !moversHideOutliers.value })
  })

  const primaryCurrencyName = computed(() => {
    const primary = exchangeData.value?.core.primary
    if (!primary) return null
    return lineById.value.get(primary)?.name ?? referenceLineById.value.get(primary)?.name ?? primary
  })
  const displayUnit = computed(() => invertRate.value ? t('common.selectedCurrency') : targetName.value)
  const displayRate = (line: ResolvedLine) => {
    const target = targetFor(line)
    if (!target) return null
    return convertRate(toTargetAmount(line.primaryValue, target.primaryValue, rateAmount.value))
  }
  const conversionFor = (line: ResolvedLine) => {
    const target = targetFor(line)
    return target ? priceConversion(line, target) : null
  }
  const formatValue = (line: ResolvedLine) => {
    const v = displayRate(line)
    if (v === null) return '—'
    return invertRate.value
      ? `${formatRateDisplay(v)} ${t('common.perOneTarget', { amount: rateAmountLabel.value, target: targetName.value })}`
      : `${formatRateDisplay(v)} ${targetName.value}`
  }
  const inverseHintFor = (line: ResolvedLine) => {
    const v = displayRate(line)
    if (v === null || formatRateDisplay(v) !== '<0.1') return undefined
    return invertRate.value
      ? t('stats.inverseHint', { from: line.name, value: formatRate(rateAmount.value / v), to: targetName.value })
      : t('stats.inverseHint', { from: targetName.value, value: formatRate(1 / v), to: line.name })
  }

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

  const stats = computed(() => {
    const target = targetLine.value
    if (!target) return []
    const items: Array<{
      id: string
      label: string
      value: string
      hint?: string
      inverseHint?: string
      image?: string
      sparkline?: Array<number | null>
      change?: number
      conversion?: PriceConversion | null
    }> = []

    const miniFor = (line: ResolvedLine | undefined) => {
      if (!line) return undefined
      const s = buildDisplaySeriesFor(line)
      return s ? seriesForRange(s) : undefined
    }

    for (const id of statCurrencyIds.value) {
      const line = lineById.value.get(id)
      if (!line) continue
      const mini = miniFor(line)
      items.push({
        id: line.id,
        label: line.name,
        value: formatValue(line),
        hint: allCategories.value ? [formatTypeLabel(line.type), line.baseType].filter(Boolean).join(' · ') : line.baseType,
        inverseHint: inverseHintFor(line),
        image: line.image,
        sparkline: mini?.sparkline,
        change: mini?.change,
        conversion: conversionFor(line)
      })
    }
    return items
  })

  const extremeSelected = computed(() => selectedExistingIds.value.filter(id => EXTREME_VALUE_IDS.has(id)))
  const itemHistoryLoading = computed(() => itemHistoryResults.value.some(result => result.isLoading))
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

  const chartLoading = computed(() => {
    if (exchangeQuery.isLoading.value) return true
    if (allCategories.value) return itemHistoryResults.value.length > 0 && itemHistoryResults.value.every(result => result.isLoading)
    return wantsHistory.value && historyQuery.isDataLoading.value
  })
  const exchangeFetching = computed(() => exchangeQuery.isFetching.value || extraResults.value.some(result => result.isFetching))
  const failedTypes = computed(() => extraTypes.value.filter((_, index) => extraResults.value[index]?.isError))

  function formatTypeLabel(exchangeType: ExchangeType): string {
    return t(`categories.${exchangeType}`)
  }

  function selectDefaults() {
    if (allCategories.value) {
      allSelection.value = [...DEFAULT_DASHBOARD_ITEMS]
      return
    }
    if (!lines.value.length) return
    selectedIds.value = defaultSelectionIds(type.value, lines.value)
  }

  function clearSelection() {
    selectedIds.value = []
  }

  function toggleCurrency(id: string) {
    selectedIds.value = selectedIds.value.includes(id)
      ? selectedIds.value.filter(x => x !== id)
      : [...selectedIds.value, id]
  }

  return {
    // settings/state
    league,
    scope,
    baseType,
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
    lines,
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
    dataSourceName,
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
    toggleCurrency,
    formatTypeLabel
  }
}
