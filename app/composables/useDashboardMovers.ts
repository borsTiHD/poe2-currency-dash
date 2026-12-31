import type { CurrencySeries, ExchangeType } from '~~/shared/types/poe'
import { priceConversion } from '~~/shared/utils/priceOrigin'
import { useGggVolumes, useMarket, useMovers } from '~/composables/usePoeApi'
import type { useDashboardPrices } from '~/composables/useDashboardPrices'
import type { useDashboardSettings, RangeMode } from '~/composables/useDashboardSettings'
import { availableMarketCategories, buildMarketRowsFromOverview, rankMarketMovers } from '~/utils/marketTable'
import { rankMovers, snapshotChange, type MoversResult } from '~/utils/movers'
import { buildSeriesWithTargetSparkline, seriesForRange, toTargetAmount } from '~/utils/rates'

/** Strongest rising and falling items of the category, or of the whole market with all categories. */
export function useDashboardMovers(settings: ReturnType<typeof useDashboardSettings>, options: {
  range: Ref<RangeMode>
  prices: ReturnType<typeof useDashboardPrices>
  externalSparkline: Ref<boolean>
  notRecorded: Ref<boolean>
  /** Amount of the target the shown rates refer to. */
  rateAmount: Ref<number>
  convertRate: (value: number | null | undefined) => number | null
  applyRateMode: (series: CurrencySeries | null) => CurrencySeries | null
  isAvailableType: (type: ExchangeType) => boolean
}) {
  const { t } = useI18n()
  const { league, type, allCategories, invertRate, settingsLoaded } = settings
  const { range, externalSparkline, notRecorded, rateAmount, convertRate, applyRateMode, isAvailableType } = options
  const { exchangeQuery, lines, targetId, targetLine } = options.prices
  const { demoMode, demoSeed, demoBuild } = useDemoMode()
  const { gggExchangeEnabled } = useAppFeatures()
  const { isHidden } = useLayoutPreferences()

  const visible = computed(() => !isHidden('dashboard', 'movers'))
  // The provider trend has no such check, so recorded categories load the snapshots for `7d` as well.
  const enabled = computed(() => visible.value && !allCategories.value && (!externalSparkline.value || !notRecorded.value))
  const moversQuery = useMovers({
    league,
    type,
    range,
    demo: demoMode,
    demoSeed,
    demoExchange: exchangeQuery.data,
    enabled
  })
  const liquidOnly = ref(true)
  const hideOutliers = ref(true)
  /** Only recorded snapshots can tell brief outliers apart. */
  const outlierCheck = computed(() => !demoBuild && (allCategories.value || (!demoMode.value && !notRecorded.value)))
  const gggVolumesQuery = useGggVolumes(league, computed(() => gggExchangeEnabled.value && !demoBuild && visible.value && liquidOnly.value))
  const marketQuery = useMarket(league, range, computed(() => allCategories.value && settingsLoaded.value && visible.value))
  const marketCategories = computed(() => availableMarketCategories(marketQuery.currentData.value?.categories).filter(category => isAvailableType(category.type)))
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
      liquidOnly: liquidOnly.value,
      showOutliers: !hideOutliers.value,
      hint: row => [t(`categories.${row.type}`), row.hint !== row.name ? row.hint : null].filter(Boolean).join(' · ')
    })
  })
  const window = computed(() => {
    if (allCategories.value) return marketWindow.value
    if (externalSparkline.value) return null
    const data = moversQuery.currentData.value
    return data?.start && data.end ? { from: data.start.t, to: data.end.t } : null
  })
  const loading = computed(() => allCategories.value
    ? marketQuery.isLoading.value || marketQuery.isPlaceholderData.value
    : exchangeQuery.isLoading.value || (!externalSparkline.value && enabled.value && moversQuery.isLoading.value))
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
    return rankMovers(candidates, { excludeId: target.id, liquidOnly: liquidOnly.value, ggg: gggVolumesQuery.currentData.value, unsettledIds, showOutliers: !hideOutliers.value })
  })

  return { movers, liquidOnly, hideOutliers, outlierCheck, window, loading }
}
