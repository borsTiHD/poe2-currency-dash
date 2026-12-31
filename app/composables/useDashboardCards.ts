import type { CurrencySeries } from '~~/shared/types/poe'
import { priceConversion, type PriceConversion } from '~~/shared/utils/priceOrigin'
import type { useDashboardPrices } from '~/composables/useDashboardPrices'
import { formatRate, formatRateDisplay, formatTargetAmount, seriesForRange, toTargetAmount, type ResolvedLine } from '~/utils/rates'

/** Market cards of the dashboard: price, change and trend of the chosen items. */
export function useDashboardCards(options: {
  ids: Ref<string[]>
  allCategories: Ref<boolean>
  invertRate: Ref<boolean>
  prices: ReturnType<typeof useDashboardPrices>
  targetName: Ref<string>
  /** Amount of the target the shown rates refer to. */
  rateAmount: Ref<number>
  convertRate: (value: number | null | undefined) => number | null
  seriesFor: (line: ResolvedLine) => CurrencySeries | null
}) {
  const { t } = useI18n()
  const { ids, allCategories, invertRate, targetName, rateAmount, convertRate, seriesFor } = options
  const { lineById, targetLine, targetFor } = options.prices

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
      ? `${formatRateDisplay(v)} ${t('common.perOneTarget', { amount: formatTargetAmount(rateAmount.value), target: targetName.value })}`
      : `${formatRateDisplay(v)} ${targetName.value}`
  }
  const inverseHintFor = (line: ResolvedLine) => {
    const v = displayRate(line)
    if (v === null || formatRateDisplay(v) !== '<0.1') return undefined
    return invertRate.value
      ? t('stats.inverseHint', { from: line.name, value: formatRate(rateAmount.value / v), to: targetName.value })
      : t('stats.inverseHint', { from: targetName.value, value: formatRate(1 / v), to: line.name })
  }

  return computed(() => {
    if (!targetLine.value) return []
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

    for (const id of ids.value) {
      const line = lineById.value.get(id)
      if (!line) continue
      const series = seriesFor(line)
      const mini = series ? seriesForRange(series) : undefined
      items.push({
        id: line.id,
        label: line.name,
        value: formatValue(line),
        hint: allCategories.value ? [t(`categories.${line.type}`), line.baseType].filter(Boolean).join(' · ') : line.baseType,
        inverseHint: inverseHintFor(line),
        image: line.image,
        sparkline: mini?.sparkline,
        change: mini?.change,
        conversion: conversionFor(line)
      })
    }
    return items
  })
}
