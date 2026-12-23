/** Largest distance (factor) at which another snapshot still backs a price. */
export const SETTLED_MAX_FACTOR = 2
/** Other snapshots that must back a price. */
export const SETTLED_MIN_CONFIRMATIONS = 3
/** Snapshots looked at before and after the checked one, the nearest first. */
export const SETTLED_NEIGHBOR_LIMIT = 6
export const SETTLED_WINDOW_MS = 24 * 60 * 60 * 1000

function isPositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

/**
 * Ids whose price only shows up briefly: fewer than `SETTLED_MIN_CONFIRMATIONS` of the neighbouring snapshots
 * have a similar one. Items with too few neighbours are not judged. Prices are compared in Divine Orbs when
 * both snapshots have it, so a move of the reference currency does not count; Divine itself is not judged.
 */
export function findUnsettledIds(rates: Record<string, number>, neighbors: Array<Record<string, number>>): string[] {
  const out: string[] = []
  for (const [id, value] of Object.entries(rates)) {
    if (id === 'divine' || !isPositive(value)) continue
    let known = 0
    let backed = 0
    for (const other of neighbors) {
      const otherValue = other[id]
      if (!isPositive(otherValue)) continue
      known++
      const scale = isPositive(rates.divine) && isPositive(other.divine) ? other.divine / rates.divine : 1
      const factor = value / otherValue * scale
      if (factor <= SETTLED_MAX_FACTOR && factor >= 1 / SETTLED_MAX_FACTOR) backed++
    }
    if (known >= SETTLED_MIN_CONFIRMATIONS && backed < SETTLED_MIN_CONFIRMATIONS) out.push(id)
  }
  return out
}
