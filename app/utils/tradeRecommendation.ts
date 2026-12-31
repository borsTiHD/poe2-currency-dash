import type { CurrencySeries } from '~~/shared/types/poe'
import type { PriceConversion } from '~~/shared/utils/priceOrigin'
import { seriesForRange } from '~/utils/rates'
import { isFinitePositive } from '~~/shared/utils/values'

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
  conversion?: PriceConversion
  sparkline: Array<number | null>
  from: RecommendationCurrency
  to: RecommendationCurrency
}

export function buildTradeRecommendation(
  displayedSeries: CurrencySeries[],
  options: {
    invertRate: boolean
    target: RecommendationCurrency
  }
): TradeRecommendation | null {
  const { invertRate, target } = options
  let best: TradeRecommendation | null = null

  for (const series of displayedSeries) {
    if (series.id === target.id) continue
    if (!isFinitePositive(series.primaryValue)) continue
    const mini = seriesForRange(series)
    if (mini.change === undefined || !Number.isFinite(mini.change)) continue

    const coin = { id: series.id, name: series.name, image: series.image }
    const candidate: TradeRecommendation = {
      coinId: series.id,
      coinName: series.name,
      coinImage: series.image,
      targetName: target.name,
      change: mini.change,
      rate: series.primaryValue,
      conversion: series.conversion,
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
