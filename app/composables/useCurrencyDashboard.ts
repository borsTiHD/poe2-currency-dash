import type { CurrencySeries, ExchangeType } from '~~/shared/types/poe'
import { DEFAULT_CURRENCY_IDS, DEFAULT_TARGET_ID, EXCHANGE_TYPES, EXTREME_VALUE_IDS, TRACKED_ITEMS_SOURCE_NAME, TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { buildSeriesWithTargetSparkline, buildTargetOptionGroups, formatRate, formatRateDisplay, formatTargetAmount, invertCurrencySeries, normalizeTargetAmount, rangeToMs, resolveLines, resolveTypicalCurrencyLines, scaleCurrencySeries, seriesForRange, toTargetAmount, usesExternalSparkline, type ResolvedLine } from '~/utils/rates'
import { useExchange, useGggStability, useGggVolumes, useHistory, useLeagues, useMovers } from '~/composables/usePoeApi'
import demoFixtureIndex from '~/demo/fixture/index.json'
import { chartRangeOf, useDashboardSettings, type RangeMode } from '~/composables/useDashboardSettings'
import { useDemoMode } from '~/composables/useDemoMode'
import { useAppFeatures } from '~/composables/useAppFeatures'
import { useLayoutPreferences } from '~/composables/useLayoutPreferences'
import { compareByLabel, compareText } from '~/utils/sort'
import { TYPICAL_CURRENCY_IDS } from '~~/shared/utils/typicalCurrencies'
import { buildTradeRecommendation } from '~/utils/tradeRecommendation'
import { rankMovers, snapshotChange, type MoversResult } from '~/utils/movers'

export function useCurrencyDashboard() {
  const { t, locale } = useI18n()
  const {
    league,
    type,
    targetId,
    selectedIds,
    range: storedRange,
    logScale,
    percentView,
    invertRate,
    chartInterval,
    statCurrencyIds,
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
  const leaguesQuery = useLeagues()
  const exchangeQuery = useExchange(league, type)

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
  const provider = computed(() => exchangeData.value?.provider ?? exchangeProvider.value)
  const isTrackedType = computed(() => type.value === TRACKED_ITEMS_TYPE)
  const dataSourceName = computed(() => isTrackedType.value ? TRACKED_ITEMS_SOURCE_NAME : provider.value)
  const sparklineWindowHours = computed(() => exchangeData.value?.sparklineWindowHours ?? 168)
  const lines = computed<ResolvedLine[]>(() => {
    const data = exchangeData.value
    if (!data || data.type !== type.value || data.league !== league.value) return []
    return resolveLines(data)
  })

  const lineById = computed(() => {
    const map = new Map<string, ResolvedLine>()
    for (const l of lines.value) map.set(l.id, l)
    return map
  })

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
    if (!settingsLoaded.value) return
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
    if (!settingsLoaded.value) return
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
    if (!settingsLoaded.value) return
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
    categoryLines: lines.value,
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

  const typeOptions = computed<Array<Array<{ label: string, value?: ExchangeType, type?: 'label' }>>>(() => {
    const primary = [
      { label: formatTypeLabel('Currency'), value: 'Currency' as ExchangeType },
      ...(tradeEnabled.value
        ? [{ label: formatTypeLabel(TRACKED_ITEMS_TYPE), value: TRACKED_ITEMS_TYPE as ExchangeType }]
        : [])
    ]
    const others = EXCHANGE_TYPES
      .filter(t => t !== 'Currency' && t !== TRACKED_ITEMS_TYPE && isAvailableType(t))
      .map(t => ({ label: formatTypeLabel(t), value: t }))
      .sort(compareByLabel)
    const groups: Array<Array<{ label: string, value?: ExchangeType, type?: 'label' }>> = []
    if (primary.length) groups.push([{ type: 'label', label: t('targetGroups.primary') }, ...primary])
    if (others.length) groups.push([{ type: 'label', label: t('targetGroups.otherCategories') }, ...others])
    return groups
  })

  watchEffect(() => {
    if (!appFeaturesLoaded.value) return
    if (type.value === TRACKED_ITEMS_TYPE && !tradeEnabled.value) type.value = 'Currency'
    if (!isAvailableType(type.value)) type.value = 'Currency'
  })

  const externalSparkline = computed(() => usesExternalSparkline(range.value, type.value))
  const usesSnapshots = computed(() => !externalSparkline.value)
  const wantsHistory = usesSnapshots

  const historyIds = computed(() => {
    const ids = new Set<string>(selectedExistingIds.value)
    if (targetId.value) ids.add(targetId.value)
    for (const id of statCurrencyIds.value) {
      if (availableIdSet.value.has(id)) ids.add(id)
    }
    return Array.from(ids)
  })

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
    // Always fetch (when league/target known) so snapshot availability/ranges are visible.
    enabled: computed(() => Boolean(league.value) && Boolean(targetId.value))
  })

  const recording = useRecording()
  const notRecorded = computed(() => !demoBuild && Boolean(league.value) && recording.isNotRecorded(league.value, type.value))

  watchEffect(() => {
    const history = historyQuery.data.value
    if (!history) return
    if (history.league !== league.value || history.type !== type.value || history.target !== targetId.value) return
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
      isTrackedType.value
        ? { label: t('ranges.7dSnapshots', { summary }), value: '7d' as RangeMode, disabled: !hasHistory }
        : demoBuild
          ? { label: t('demoBuild.range7d'), value: '7d' as RangeMode }
          : { label: t('ranges.7d', { provider: provider.value }), value: '7d' as RangeMode, external: true },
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

  function buildDisplaySeriesFor(line: ResolvedLine): CurrencySeries | null {
    const target = targetLine.value
    if (!target) return null
    const hist = historyQuery.currentData.value?.points ?? {}
    const points = externalSparkline.value ? [] : (hist[line.id] ?? [])
    const volumePoints = externalSparkline.value ? [] : (historyQuery.currentData.value?.volumes?.[line.id] ?? [])
    // Use both coin+target sparkline percent series to reconstruct absolute
    // values per point, then compute the cross-rate (sparkline is % change, not price).
    return applyRateMode(buildSeriesWithTargetSparkline(line, target, points, volumePoints))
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

  const targetName = computed(() => targetLine.value?.name || targetId.value || t('common.target'))
  const rateAmountLabel = computed(() => formatTargetAmount(rateAmount.value))
  const tradeRecommendation = computed(() => buildTradeRecommendation(displaySeries.value, {
    range: range.value,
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
  const moversEnabled = computed(() => usesSnapshots.value && moversVisible.value)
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
  const gggVolumesQuery = useGggVolumes(league, computed(() => gggExchangeEnabled.value && !demoBuild && moversVisible.value && moversLiquidOnly.value))
  const stabilityEnabled = computed(() => gggExchangeEnabled.value && !demoBuild && !isHidden('dashboard', 'stability'))
  const stabilityQuery = useGggStability(league, stabilityEnabled)
  const stability = computed(() => stabilityEnabled.value ? stabilityQuery.currentData.value ?? null : null)
  const moversWindow = computed(() => {
    if (externalSparkline.value) return null
    const data = moversQuery.currentData.value
    return data?.start && data.end ? { from: data.start.t, to: data.end.t } : null
  })
  const moversLoading = computed(() => exchangeQuery.isLoading.value
    || (moversEnabled.value && moversQuery.isLoading.value))
  const movers = computed<MoversResult | null>(() => {
    const target = targetLine.value
    if (!target || !lines.value.length) return null
    const external = externalSparkline.value
    const data = moversQuery.currentData.value
    if (!external && !data) return null
    const candidates = lines.value.map((line) => {
      const rate = convertRate(toTargetAmount(line.primaryValue, target.primaryValue, rateAmount.value))
      if (!external) return { line, rate, change: snapshotChange(data, line.id, target.id, invertRate.value) }
      const series = applyRateMode(buildSeriesWithTargetSparkline(line, target, [], []))
      return { line, rate, change: series ? seriesForRange(series, range.value).change : undefined }
    })
    return rankMovers(candidates, { excludeId: target.id, liquidOnly: moversLiquidOnly.value, ggg: gggVolumesQuery.currentData.value })
  })

  const primaryCurrencyName = computed(() => {
    const primary = exchangeData.value?.core.primary
    if (!primary) return null
    return lineById.value.get(primary)?.name ?? referenceLineById.value.get(primary)?.name ?? primary
  })
  const displayUnit = computed(() => invertRate.value ? t('common.selectedCurrency') : targetName.value)
  const displayRate = (line: ResolvedLine) => {
    const target = targetLine.value
    if (!target) return null
    return convertRate(toTargetAmount(line.primaryValue, target.primaryValue, rateAmount.value))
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

  const lastUpdated = computed(() => {
    const ts = exchangeData.value?.fetchedAt
    if (!ts) return null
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
    }> = []

    const miniFor = (line: ResolvedLine | undefined) => {
      if (!line) return undefined
      const s = buildDisplaySeriesFor(line)
      return s ? seriesForRange(s, range.value) : undefined
    }

    for (const id of statCurrencyIds.value) {
      const line = lineById.value.get(id)
      if (!line) continue
      const mini = miniFor(line)
      items.push({
        id: line.id,
        label: line.name,
        value: formatValue(line),
        hint: line.baseType,
        inverseHint: inverseHintFor(line),
        image: line.image,
        sparkline: mini?.sparkline,
        change: mini?.change
      })
    }
    return items
  })

  const extremeSelected = computed(() => selectedExistingIds.value.filter(id => EXTREME_VALUE_IDS.has(id)))
  const sourceNote = computed(() => type.value === TRACKED_ITEMS_TYPE
    ? t('market.sourceNoteTracked')
    : null)

  function formatTypeLabel(exchangeType: ExchangeType): string {
    return t(`categories.${exchangeType}`)
  }

  function selectDefaults() {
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
    type,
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
    wantsHistory,
    // actions
    selectDefaults,
    clearSelection,
    toggleCurrency,
    formatTypeLabel
  }
}
