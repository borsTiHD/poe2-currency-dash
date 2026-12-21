import type { GggItemStats } from '~~/shared/types/poe'

/** Hours with trades needed before the rate swing says anything. */
export const GGG_SWING_MIN_HOURS = 6

const EMPTY_STATS: GggItemStats = { stock: null, tradedHours: 0, swing: null }

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

function amount(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

interface Collected {
  stockByHour: Map<number, number>
  tradedHours: Set<number>
  rates: Map<number, number[]>
}

function swingOf(rates: Map<number, number[]>): number | null {
  let best: number[] = []
  for (const list of rates.values()) {
    if (list.length > best.length) best = list
  }
  if (best.length < GGG_SWING_MIN_HOURS) return null
  const center = median(best)
  return median(best.map(rate => Math.abs(rate / center - 1))) * 100
}

/**
 * Supply and rate swing per item over the given stored hours, from its pairs with the main
 * currencies (`references`, item indexes). Stock: lowest order book stock of the hour summed over
 * those pairs, median of all hours with data. Swing: median distance of the hourly volume weighted
 * rate from its median, against the main currency with the most traded hours. The order ratios are
 * not used, single outlier orders make them meaningless.
 */
export function collectGggItemStats(hours: Iterable<number[][]>, references: ReadonlySet<number>, only?: number): Map<number, GggItemStats> {
  const collected = new Map<number, Collected>()
  let hour = 0
  for (const pairs of hours) {
    hour++
    for (const row of pairs) {
      const a = row[0]
      const b = row[1]
      if (a === undefined || b === undefined) continue
      for (const side of [0, 1] as const) {
        const self = side === 0 ? a : b
        const partner = side === 0 ? b : a
        if (!references.has(partner) || (only !== undefined && self !== only)) continue
        let entry = collected.get(self)
        if (!entry) {
          entry = { stockByHour: new Map(), tradedHours: new Set(), rates: new Map() }
          collected.set(self, entry)
        }
        entry.stockByHour.set(hour, (entry.stockByHour.get(hour) ?? 0) + amount(row[8 + side]))
        const volSelf = amount(row[2 + side])
        const volPartner = amount(row[3 - side])
        if (!volSelf || !volPartner) continue
        entry.tradedHours.add(hour)
        const rates = entry.rates.get(partner) ?? []
        rates.push(volPartner / volSelf)
        entry.rates.set(partner, rates)
      }
    }
  }
  return new Map([...collected].map(([idx, entry]) => [idx, {
    stock: median([...entry.stockByHour.values()]),
    tradedHours: entry.tradedHours.size,
    swing: swingOf(entry.rates)
  }]))
}

export function gggItemStatsOf(hours: Iterable<number[][]>, references: ReadonlySet<number>, idx: number): GggItemStats {
  return collectGggItemStats(hours, references, idx).get(idx) ?? { ...EMPTY_STATS }
}
