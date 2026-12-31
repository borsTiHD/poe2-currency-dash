import type { PriceConversion } from '~~/shared/utils/priceOrigin'
import type { ExchangeType, GggVolumesResponse, MoversApiResponse } from '~~/shared/types/poe'
import {
  buildSeriesWithTargetSparkline,
  invertCurrencySeries,
  seriesForRange,
  type ResolvedLine
} from '~/utils/rates'
import { isFinitePositive } from '~~/shared/utils/values'

export const MOVERS_LIMIT = 5
export const MOVERS_LIQUIDITY_QUANTILE = 0.25
const MIN_LIQUIDITY_COVERAGE = 0.5

export interface MoverCandidate {
  line: ResolvedLine
  change: number | undefined
  rate: number | null
  conversion?: PriceConversion | null
}

export interface MoverEntry {
  type: ExchangeType
  id: string
  name: string
  image?: string
  hint?: string
  change: number
  rate: number | null
  /** Set when the price is converted instead of coming from trades against the target. */
  conversion?: PriceConversion | null
  unsettled?: boolean
}

export interface MoversResult {
  rising: MoverEntry[]
  falling: MoverEntry[]
  ranked: number
  hiddenIlliquid: number
  /** Strong enough for the lists, but a price of theirs only showed up briefly; left out unless outliers are shown. */
  unsettled: MoverEntry[]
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
 * Displayed change of one line vs. the target for a range: provider sparkline while
 * `external` (see `usesExternalSparkline`), otherwise the first/latest snapshot pair from `/api/movers`.
 */
export function lineRangeChange(
  line: ResolvedLine,
  target: ResolvedLine,
  options: { external: boolean, invert: boolean, movers?: Pick<MoversApiResponse, 'start' | 'end'> }
): { change?: number, sparkline: Array<number | null> } {
  if (options.external) {
    const series = buildSeriesWithTargetSparkline(line, target, [], [], true)
    if (!series) return { sparkline: [] }
    const mini = seriesForRange(options.invert ? invertCurrencySeries(series) : series)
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

export type GggLiquidityData = Pick<GggVolumesResponse, 'stats' | 'coveredHours'>

/**
 * Value of the typical GGG exchange supply (units on offer x price; units alone would favour cheap
 * items). 0 for items traded in less than half of the covered hours, undefined without data.
 */
export function gggLiquidityValue(ggg: GggLiquidityData | undefined, key: string, price: number | null | undefined): number | undefined {
  const stats = ggg?.stats[key]
  if (!ggg || !stats || stats.stock === null || !isFinitePositive(price)) return undefined
  return stats.tradedHours * 2 < ggg.coveredHours ? 0 : stats.stock * price
}

function hasLiquidityCoverage(values: Array<number | undefined>): boolean {
  const known = values.filter(value => value !== undefined).length
  return known > 0 && known >= values.length * MIN_LIQUIDITY_COVERAGE
}

/**
 * Liquidity of the lines of one category on a single scale: GGG exchange supply when at least half
 * of the lines have it, otherwise the provider volume or listing count for all of them.
 */
export function pickLiquidity(lines: Array<{ ggg: number | undefined, provider: number | undefined }>): Array<number | undefined> {
  const ggg = lines.map(line => line.ggg)
  return hasLiquidityCoverage(ggg) ? ggg : lines.map(line => line.provider)
}

/**
 * Lower liquidity bound (quantile of all known values). Returns null when too few
 * lines carry liquidity data to judge, so the filter never hides a whole category.
 */
export function liquidityThreshold(liquidity: Array<number | undefined>, quantile = MOVERS_LIQUIDITY_QUANTILE): number | null {
  if (!hasLiquidityCoverage(liquidity)) return null
  const values = liquidity
    .filter((value): value is number => value !== undefined)
    .sort((a, b) => a - b)
  const index = Math.min(values.length - 1, Math.max(0, Math.floor(quantile * values.length)))
  return values[index]!
}

/** Flags the illiquid lines of one category; items without any liquidity stay hidden even when the bound is 0. */
export function illiquidFlags(lines: Array<{ ggg: number | undefined, provider: number | undefined }>): boolean[] {
  const liquidity = pickLiquidity(lines)
  const threshold = liquidityThreshold(liquidity)
  if (threshold === null) return lines.map(() => false)
  return liquidity.map(value => value === undefined || value <= 0 || value < threshold)
}

export function rankMovers(
  candidates: MoverCandidate[],
  options: { excludeId?: string, liquidOnly: boolean, limit?: number, ggg?: GggLiquidityData, unsettledIds?: ReadonlySet<string>, showOutliers?: boolean }
): MoversResult {
  const limit = options.limit ?? MOVERS_LIMIT
  const illiquid = options.liquidOnly
    ? illiquidFlags(candidates.map(({ line }) => ({
        ggg: gggLiquidityValue(options.ggg, `${line.type}:${line.id}`, line.primaryValue),
        provider: liquidityValue(line)
      })))
    : []
  const entries: MoverEntry[] = []
  let hiddenIlliquid = 0

  for (const [index, { line, change, rate, conversion }] of candidates.entries()) {
    if (line.id === options.excludeId) continue
    if (change === undefined || !Number.isFinite(change)) continue
    if (illiquid[index]) {
      hiddenIlliquid++
      continue
    }
    entries.push({ type: line.type, id: line.id, name: line.name, image: line.image, hint: line.baseType, change, rate, conversion, unsettled: options.unsettledIds?.has(line.id) })
  }

  return rankMoverEntries(entries, { hiddenIlliquid, limit, showOutliers: options.showOutliers })
}

/** Strongest entries per direction. Brief outliers only make it into `unsettled`, or into both with `showOutliers`. */
export function rankMoverEntries(
  entries: MoverEntry[],
  options: { hiddenIlliquid: number, limit?: number, showOutliers?: boolean }
): MoversResult {
  const limit = options.limit ?? MOVERS_LIMIT
  const byName = (a: MoverEntry, b: MoverEntry) => a.name.localeCompare(b.name)
  const rising = entries
    .filter(entry => entry.change > 0)
    .sort((a, b) => b.change - a.change || byName(a, b))
  const falling = entries
    .filter(entry => entry.change < 0)
    .sort((a, b) => a.change - b.change || byName(a, b))
  const listed = (list: MoverEntry[]) => list.filter(entry => options.showOutliers || !entry.unsettled).slice(0, limit)
  const outliers = (list: MoverEntry[]) => list.slice(0, limit).filter(entry => entry.unsettled)

  return {
    rising: listed(rising),
    falling: listed(falling),
    ranked: entries.length,
    hiddenIlliquid: options.hiddenIlliquid,
    unsettled: [...outliers(rising), ...outliers(falling)]
  }
}
