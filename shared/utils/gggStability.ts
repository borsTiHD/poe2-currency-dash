import type { GggStabilityMetrics, GggStabilityReference } from '../types/poe'
import { GGG_HOUR_MS, gggPairSides } from './gggItemSeries'
import type { GggHourRow } from './gggItemSeries'

/**
 * Three days: in a check against recorded hours the ranking of this window said more about the next 48 hours
 * than that of a week, which still carries the price chaos of a league start.
 */
export const GGG_STABILITY_WINDOW_HOURS = 72
/** Stored hours needed before a ranking says anything. */
export const GGG_STABILITY_MIN_HOURS = 60
/** Hours per price point: the median of the hourly average rates hides single odd trades. */
export const GGG_STABILITY_BUCKET_HOURS = 4
/** Share of the stored hours an item has to be traded in. */
export const GGG_STABILITY_MIN_TRADED_SHARE = 0.9
/** Items below this quantile of the turnover of all regularly traded items are left out. */
export const GGG_STABILITY_TURNOVER_QUANTILE = 0.5

const BUCKETS_PER_DAY = 24 / GGG_STABILITY_BUCKET_HOURS

export interface GggStabilityRefs {
  divine: number
  exalted: number
  chaos: number
}

export interface GggStabilityEntry extends GggStabilityMetrics {
  self: number
  price: number
  turnover: number
  prices: Array<number | null>
}

export interface GggStabilityResult {
  coveredHours: number
  /** Best items first; empty while fewer than `GGG_STABILITY_MIN_HOURS` hours are stored. */
  entries: GggStabilityEntry[]
  references: GggStabilityReference[]
}

/** Start of the oldest hour the ranking for `latestHour` reads (epoch ms). */
export function gggStabilitySince(latestHour: number): number {
  return latestHour - (GGG_STABILITY_WINDOW_HOURS - 1) * GGG_HOUR_MS
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

/**
 * Percent the last price is below the highest one that held for two buckets in a row. A handful of
 * mispriced trades can lift a single bucket to many times the usual price; measured from there an
 * item at its normal price would look like it crashed.
 */
function belowHeldHigh(prices: number[]): number {
  let high = 0
  for (let index = 1; index < prices.length; index++) high = Math.max(high, Math.min(prices[index - 1]!, prices[index]!))
  return high > 0 ? Math.max(0, 1 - prices.at(-1)! / high) * 100 : 0
}

/** Null with fewer than two prices. */
export function stabilityMetrics(prices: Array<number | null>): GggStabilityMetrics | null {
  let first: number | null = null
  let last: number | null = null
  let points = 0
  let high = 0
  let drawdown = 0
  let worstDay = 0
  for (const [index, price] of prices.entries()) {
    if (price === null) continue
    points++
    first ??= price
    last = price
    high = Math.max(high, price)
    drawdown = Math.max(drawdown, 1 - price / high)
    const dayBefore = prices[index - BUCKETS_PER_DAY]
    if (dayBefore) worstDay = Math.max(worstDay, 1 - price / dayBefore)
  }
  if (first === null || last === null || points < 2) return null
  return { drawdown: drawdown * 100, belowHigh: belowHeldHigh(prices.filter(price => price !== null)), worstDay: worstDay * 100, change: (last / first - 1) * 100 }
}

interface Collected {
  turnover: number
  tradedHours: number
  rates: number[][]
}

/**
 * Ranks items by how little they fell from a previous high, measured in Divine Orbs: the other main
 * currencies lose value over a league, against them almost everything looks stable. Prices are volume
 * weighted averages of the trades against the main currencies, never order ratios. Only items traded in
 * nearly every hour and with a turnover above the median count, the price of the others is noise.
 */
export function buildGggStability(hourRows: GggHourRow[], refs: GggStabilityRefs, latestHour: number): GggStabilityResult {
  const since = gggStabilitySince(latestHour)
  const hours = hourRows
    .filter(row => row.hour >= since && row.hour <= latestHour)
    .sort((a, b) => a.hour - b.hour)
  const collected = new Map<number, Collected>()
  const inDivine = new Map<number, number>([[refs.divine, 1]])
  const referenceRates = { exalted: [] as number[][], chaos: [] as number[][] }
  const bucketsWithData = new Set<number>()
  let coveredHours = 0

  for (const { hour, pairs } of hours) {
    const sides = pairs.flatMap(gggPairSides)
    for (const side of sides) {
      if (side.partner === refs.divine && (side.self === refs.exalted || side.self === refs.chaos)) {
        inDivine.set(side.self, side.volPartner / side.volSelf)
      }
    }
    // Right after a league start nothing can be converted into Divine yet.
    if (!sides.length || !inDivine.has(refs.exalted)) continue
    coveredHours++
    const bucket = Math.floor((latestHour - hour) / GGG_HOUR_MS / GGG_STABILITY_BUCKET_HOURS)
    bucketsWithData.add(bucket)
    for (const id of ['exalted', 'chaos'] as const) {
      const rate = inDivine.get(refs[id])
      if (rate !== undefined) (referenceRates[id][bucket] ??= []).push(rate)
    }

    const hourly = new Map<number, { units: number, value: number }>()
    for (const side of sides) {
      const rate = inDivine.get(side.partner)
      if (rate === undefined || side.self === refs.divine || inDivine.has(side.self)) continue
      const entry = hourly.get(side.self) ?? { units: 0, value: 0 }
      entry.units += side.volSelf
      entry.value += side.volPartner * rate
      hourly.set(side.self, entry)
    }
    for (const [self, { units, value }] of hourly) {
      let entry = collected.get(self)
      if (!entry) {
        entry = { turnover: 0, tradedHours: 0, rates: [] }
        collected.set(self, entry)
      }
      entry.turnover += value
      entry.tradedHours++
      ;(entry.rates[bucket] ??= []).push(value / units)
    }
  }

  if (coveredHours < GGG_STABILITY_MIN_HOURS) return { coveredHours, entries: [], references: [] }

  const bucketCount = Math.max(...bucketsWithData) + 1
  const pricesOf = (rates: number[][]): Array<number | null> => Array.from({ length: bucketCount }, (_, index) => {
    const values = rates[bucketCount - 1 - index]
    return values?.length ? median(values) : null
  })

  const regular = [...collected]
    .filter(([, entry]) => entry.tradedHours >= coveredHours * GGG_STABILITY_MIN_TRADED_SHARE)
    .filter(([, entry]) => [...bucketsWithData].every(bucket => entry.rates[bucket]?.length))
  const turnovers = regular.map(([, entry]) => entry.turnover).sort((a, b) => a - b)
  const minTurnover = turnovers[Math.floor(turnovers.length * GGG_STABILITY_TURNOVER_QUANTILE)] ?? 0
  const entries = regular
    .filter(([, entry]) => entry.turnover >= minTurnover)
    .flatMap(([self, entry]): GggStabilityEntry[] => {
      const prices = pricesOf(entry.rates)
      const metrics = stabilityMetrics(prices)
      if (!metrics) return []
      return [{ self, ...metrics, price: prices.at(-1)!, turnover: entry.turnover / coveredHours * 24, prices }]
    })
    .sort((a, b) => a.drawdown - b.drawdown || b.turnover - a.turnover)

  const exalted = pricesOf(referenceRates.exalted)
  const chaos = pricesOf(referenceRates.chaos)
  const divineInChaos = chaos.map(price => price === null ? null : 1 / price)
  const references = ([
    ['divine', 'chaos', divineInChaos],
    ['exalted', 'divine', exalted],
    ['chaos', 'divine', chaos]
  ] as const).flatMap(([id, against, prices]): GggStabilityReference[] => {
    const metrics = stabilityMetrics(prices)
    const price = prices.findLast(value => value !== null)
    return metrics && price ? [{ id, against, ...metrics, price }] : []
  })
  return { coveredHours, entries, references }
}
