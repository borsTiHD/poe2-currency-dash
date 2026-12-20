import type { ExchangeType, MoversApiResponse } from '~~/shared/types/poe'
import type { ChangeRangeMode } from '~~/shared/types/constants'
import {
  buildSeriesWithTargetSparkline,
  invertCurrencySeries,
  isFinitePositive,
  seriesForRange,
  usesExternalSparkline,
  type ResolvedLine
} from '~/utils/rates'

export const MOVERS_LIMIT = 5
export const MOVERS_LIQUIDITY_QUANTILE = 0.25
const MIN_LIQUIDITY_COVERAGE = 0.5

export interface MoverCandidate {
  line: ResolvedLine
  change: number | undefined
  rate: number | null
}

export interface MoverEntry {
  id: string
  name: string
  image?: string
  hint?: string
  change: number
  rate: number | null
}

export interface MoversResult {
  rising: MoverEntry[]
  falling: MoverEntry[]
  ranked: number
  hiddenIlliquid: number
}

/**
 * Percent change of the displayed rate between two snapshots: both snapshots are
 * converted into the target first (coin / target primaryValue), inversion flips
 * the direction like `invertRate` does for every other displayed value.
 */
export function snapshotChange(
  movers: Pick<MoversApiResponse, 'start' | 'end'> | undefined,
  id: string,
  targetId: string,
  invert: boolean
): number | undefined {
  const start = movers?.start?.rates
  const end = movers?.end?.rates
  if (!start || !end) return undefined
  const coinStart = start[id]
  const coinEnd = end[id]
  const targetStart = start[targetId]
  const targetEnd = end[targetId]
  if (!isFinitePositive(coinStart) || !isFinitePositive(coinEnd)
    || !isFinitePositive(targetStart) || !isFinitePositive(targetEnd)) return undefined
  const from = coinStart / targetStart
  const to = coinEnd / targetEnd
  const ratio = invert ? from / to : to / from
  const change = (ratio - 1) * 100
  return Number.isFinite(change) ? change : undefined
}

/**
 * Displayed change of one line vs. the target for a range: provider sparkline for
 * the external `7d` range, otherwise the first/latest snapshot pair from `/api/movers`.
 */
export function lineRangeChange(
  line: ResolvedLine,
  target: ResolvedLine,
  options: { type: ExchangeType, range: ChangeRangeMode, invert: boolean, movers?: Pick<MoversApiResponse, 'start' | 'end'> }
): { change?: number, sparkline: Array<number | null> } {
  if (usesExternalSparkline(options.range, options.type)) {
    const series = buildSeriesWithTargetSparkline(line, target, [], [])
    if (!series) return { sparkline: [] }
    const mini = seriesForRange(options.invert ? invertCurrencySeries(series) : series, options.range)
    return { change: mini.change, sparkline: mini.sparkline }
  }
  return { change: snapshotChange(options.movers, line.id, target.id, options.invert), sparkline: [] }
}

/** Traded volume (exchange categories) or listing count (uniques, tracked items) as liquidity proxy. */
export function liquidityValue(line: Pick<ResolvedLine, 'volumePrimaryValue' | 'listingCount'>): number | undefined {
  if (isFinitePositive(line.volumePrimaryValue)) return line.volumePrimaryValue
  if (isFinitePositive(line.listingCount)) return line.listingCount
  return undefined
}

/**
 * Lower liquidity bound (quantile of all known values). Returns null when too few
 * lines carry liquidity data to judge, so the filter never hides a whole category.
 */
export function liquidityThreshold(
  lines: Array<Pick<ResolvedLine, 'volumePrimaryValue' | 'listingCount'>>,
  quantile = MOVERS_LIQUIDITY_QUANTILE
): number | null {
  const values = lines
    .map(liquidityValue)
    .filter((value): value is number => value !== undefined)
    .sort((a, b) => a - b)
  if (!values.length || values.length < lines.length * MIN_LIQUIDITY_COVERAGE) return null
  const index = Math.min(values.length - 1, Math.max(0, Math.floor(quantile * values.length)))
  return values[index]!
}

export function rankMovers(
  candidates: MoverCandidate[],
  options: { excludeId?: string, liquidOnly: boolean, limit?: number }
): MoversResult {
  const limit = options.limit ?? MOVERS_LIMIT
  const threshold = options.liquidOnly ? liquidityThreshold(candidates.map(c => c.line)) : null
  const entries: MoverEntry[] = []
  let hiddenIlliquid = 0

  for (const { line, change, rate } of candidates) {
    if (line.id === options.excludeId) continue
    if (change === undefined || !Number.isFinite(change)) continue
    if (threshold !== null) {
      const liquidity = liquidityValue(line)
      if (liquidity === undefined || liquidity < threshold) {
        hiddenIlliquid++
        continue
      }
    }
    entries.push({ id: line.id, name: line.name, image: line.image, hint: line.baseType, change, rate })
  }

  const byName = (a: MoverEntry, b: MoverEntry) => a.name.localeCompare(b.name)
  const rising = entries
    .filter(entry => entry.change > 0)
    .sort((a, b) => b.change - a.change || byName(a, b))
    .slice(0, limit)
  const falling = entries
    .filter(entry => entry.change < 0)
    .sort((a, b) => a.change - b.change || byName(a, b))
    .slice(0, limit)

  return { rising, falling, ranked: entries.length, hiddenIlliquid }
}
