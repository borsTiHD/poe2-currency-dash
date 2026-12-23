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
