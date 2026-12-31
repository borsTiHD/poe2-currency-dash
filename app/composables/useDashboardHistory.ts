import type { ExchangeType, HistoryApiResponse } from '~~/shared/types/poe'
import { useHistories, useHistory } from '~/composables/usePoeApi'
import type { useDashboardPrices } from '~/composables/useDashboardPrices'
import type { useDashboardSelection } from '~/composables/useDashboardSelection'
import type { useDashboardSettings, RangeMode } from '~/composables/useDashboardSettings'
import { HISTORY_BASE_RESOLUTION_MINUTES } from '~/utils/chartInterval'
import type { DashboardItem } from '~/utils/dashboardItems'
import { rangeToMs, type ResolvedLine } from '~/utils/rates'

/** Recorded snapshots of the shown items. */
export function useDashboardHistory(settings: ReturnType<typeof useDashboardSettings>, options: {
  baseType: Ref<ExchangeType>
  range: Ref<RangeMode>
  visibleItems: Ref<DashboardItem[]>
  visibleCards: Ref<DashboardItem[]>
  externalSparkline: Ref<boolean>
  /** Whether a category shows the provider's 7 day trend instead of snapshots. */
  isExternal: (type: ExchangeType) => boolean
  prices: ReturnType<typeof useDashboardPrices>
  selection: ReturnType<typeof useDashboardSelection>
}) {
  const { league, allCategories } = settings
  const { baseType, range, visibleItems, visibleCards, externalSparkline, isExternal } = options
  const { exchangeQuery, exchangeData, extraExchanges, targetId } = options.prices
  const { selectedExistingIds, statCurrencyIds, availableIdSet } = options.selection
  const { demoMode, demoSeed } = useDemoMode()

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
  const itemHistoryLoading = computed(() => itemHistoryResults.value.some(result => result.isLoading))
  const historyLoading = computed(() => {
    if (allCategories.value) return itemHistoryResults.value.length > 0 && itemHistoryResults.value.every(result => result.isLoading)
    return !externalSparkline.value && historyQuery.isDataLoading.value
  })

  return { historySince, historyQuery, historyFor, historyLoading, itemHistoryLoading }
}
