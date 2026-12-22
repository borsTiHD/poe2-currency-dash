import type { GggArbitrageLeg } from '~~/shared/types/poe'
import type { GggHourRow } from '~~/server/utils/gggExchangeDays'

/** Hours looked at for how regularly a way is traded and for its usual rate. */
export const GGG_LEG_STATS_HOURS = 24
/** Hours with trades needed before the newest rate is compared with the usual one. */
const RATE_CHANGE_MIN_HOURS = 6

interface Collected {
  units: number
  rates: number[]
  itemStock: [number, number] | null
  currencyStock: [number, number] | null
}

function amount(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

function toLeg(entry: Collected): GggArbitrageLeg {
  const newest = entry.rates.at(-1)
  return {
    units: entry.units,
    hours: entry.rates.length,
    itemStock: entry.itemStock,
    currencyStock: entry.currencyStock,
    rateChange: newest !== undefined && entry.rates.length >= RATE_CHANGE_MIN_HOURS ? (newest / median(entry.rates) - 1) * 100 : null
  }
}

/**
 * Market activity of every item against each main currency (`refs`), from the stored hours in ascending
 * order: units traded and the newest order book stock since `windowStart`, plus traded hours and the change
 * of the newest hourly rate against its median over all given hours.
 */
export function collectGggArbitrageLegs(hours: Iterable<GggHourRow>, refs: ReadonlySet<number>, windowStart: number): Map<number, Map<number, GggArbitrageLeg>> {
  const collected = new Map<number, Map<number, Collected>>()
  for (const { hour, pairs } of hours) {
    const inWindow = hour >= windowStart
    for (const row of pairs) {
      for (const side of [0, 1] as const) {
        const self = row[side]
        const ref = row[1 - side]
        if (self === undefined || ref === undefined || !refs.has(ref)) continue
        let legs = collected.get(self)
        if (!legs) collected.set(self, legs = new Map())
        let entry = legs.get(ref)
        if (!entry) legs.set(ref, entry = { units: 0, rates: [], itemStock: null, currencyStock: null })
        const volSelf = amount(row[2 + side])
        const volRef = amount(row[3 - side])
        if (volSelf && volRef) entry.rates.push(volRef / volSelf)
        if (!inWindow) continue
        if (volSelf && volRef) entry.units += volSelf
        entry.itemStock = [amount(row[8 + side]), amount(row[10 + side])]
        entry.currencyStock = [amount(row[9 - side]), amount(row[11 - side])]
      }
    }
  }
  return new Map([...collected].map(([self, legs]) => [self, new Map([...legs].map(([ref, entry]) => [ref, toLeg(entry)]))]))
}
