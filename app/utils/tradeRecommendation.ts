import type { CurrencySeries } from '~~/shared/types/poe'
import type { RangeMode } from '~/composables/useDashboardSettings'
import { isFinitePositive, seriesForRange } from '~/utils/rates'

export interface RecommendationCurrency {
  id: string
  name: string
  image?: string
  amount?: number
}

export interface TradeRecommendation {
  coinId: string
  coinName: string
  coinImage?: string
  targetName: string
  change: number
  rate: number
  sparkline: Array<number | null>
  from: RecommendationCurrency
  to: RecommendationCurrency
}

export function buildTradeRecommendation(
  displayedSeries: CurrencySeries[],
  options: {
    range: RangeMode
    invertRate: boolean
    target: RecommendationCurrency
  }
): TradeRecommendation | null {
  const { range, invertRate, target } = options
  let best: TradeRecommendation | null = null

  for (const series of displayedSeries) {
    if (series.id === target.id) continue
    if (!isFinitePositive(series.primaryValue)) continue
    const mini = seriesForRange(series, range)
    if (mini.change === undefined || !Number.isFinite(mini.change)) continue

    const coin = { id: series.id, name: series.name, image: series.image }
    const candidate: TradeRecommendation = {
      coinId: series.id,
      coinName: series.name,
      coinImage: series.image,
      targetName: target.name,
      change: mini.change,
      rate: series.primaryValue,
      sparkline: mini.sparkline,
      from: invertRate ? target : coin,
      to: invertRate ? coin : target
    }

    if (!best || candidate.change > best.change
      || (candidate.change === best.change && candidate.coinName.localeCompare(best.coinName) < 0)) {
      best = candidate
    }
  }

  return best
}
