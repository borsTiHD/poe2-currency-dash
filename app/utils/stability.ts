import type { GggArbitrageCurrency, GggStabilityReference } from '~~/shared/types/poe'

export type StabilityTrend = 'rising' | 'calm' | 'falling'

/** Change (percent over the ranking window) up to which a price counts as calm. */
export const STABILITY_CALM_CHANGE = 10

/** Tells items that merely kept their value from those that climbed, which can fall back again. */
export function stabilityTrend(change: number): StabilityTrend {
  if (change > STABILITY_CALM_CHANGE) return 'rising'
  return change < -STABILITY_CALM_CHANGE ? 'falling' : 'calm'
}

/** Losses are stored as positive percent. */
export function formatLoss(value: number): string {
  return value < 0.05 ? '0.0%' : `-${value.toFixed(1)}%`
}

/**
 * Currency the prices are shown in and its value in Divine Orbs, from the same exchange hours as the ranking.
 * Item targets and currencies without trades fall back to Divine, the measure of the ranking.
 */
export function stabilityPriceUnit(targetId: string, references: GggStabilityReference[]): { id: GggArbitrageCurrency, inDivine: number } {
  const reference = references.find(entry => entry.id === targetId && entry.against === 'divine')
  return reference ? { id: reference.id, inDivine: reference.price } : { id: 'divine', inDivine: 1 }
}
