import type { GggArbitrageRoute, GggArbitrageRow } from '~~/shared/types/poe'

export const ARBITRAGE_SORTS = ['excess', 'deviation', 'volume', 'streak'] as const
export type ArbitrageSort = typeof ARBITRAGE_SORTS[number]
export const ARBITRAGE_MIN_VOLUMES: readonly number[] = [0, 500, 5000, 50000]
export const ARBITRAGE_MAX_SPANS: readonly number[] = [0, 1.5, 3]
export const ARBITRAGE_PAGE_SIZE = 50

export interface ArbitrageRow extends GggArbitrageRow {
  /** Deviation minus the median deviation of the shown rows on the same detour (percentage points). */
  excess: number
}

export function medianOf(values: number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

export function routeMedians(rows: GggArbitrageRow[]): Record<GggArbitrageRoute, number | null> {
  return {
    divine: medianOf(rows.filter(row => row.via === 'divine').map(row => row.deviation)),
    chaos: medianOf(rows.filter(row => row.via === 'chaos').map(row => row.deviation))
  }
}

/** Adds the deviation relative to the median of the given rows per detour, so the general bias of the averages drops out. */
export function withRouteExcess(rows: GggArbitrageRow[]): ArbitrageRow[] {
  const medians = routeMedians(rows)
  return rows.map(row => ({ ...row, excess: row.deviation - (medians[row.via] ?? 0) }))
}

export interface ArbitrageFilter {
  query: string
  route: GggArbitrageRoute | 'all'
  /** Minimum traded volume in Exalted on both legs (0 = off). */
  minVolumeEx: number
  /** Minimum price in Exalted (direct rate). */
  minPriceEx: number
  /** Maximum order ratio span on both legs (0 = off; legs without span never pass an active limit). */
  maxSpan: number
}

export function arbitrageMinVolume(row: GggArbitrageRow): number {
  return Math.min(row.volumeDirectEx, row.volumeLegEx)
}

export function filterArbitrageRows<T extends GggArbitrageRow>(rows: T[], filter: ArbitrageFilter): T[] {
  const query = filter.query.trim().toLowerCase()
  return rows.filter((row) => {
    if (filter.route !== 'all' && row.via !== filter.route) return false
    if (query && !row.name.toLowerCase().includes(query) && !(row.id ?? '').toLowerCase().includes(query)) return false
    if (filter.minVolumeEx > 0 && arbitrageMinVolume(row) < filter.minVolumeEx) return false
    if (filter.minPriceEx > 0 && row.direct < filter.minPriceEx) return false
    if (filter.maxSpan > 0) {
      if (row.spanDirect === null || row.spanLeg === null) return false
      if (row.spanDirect > filter.maxSpan || row.spanLeg > filter.maxSpan) return false
    }
    return true
  })
}

const SORT_VALUE: Record<ArbitrageSort, (row: ArbitrageRow) => number> = {
  excess: row => Math.abs(row.excess),
  deviation: row => Math.abs(row.deviation),
  volume: arbitrageMinVolume,
  streak: row => row.streak * 1000 + Math.abs(row.excess)
}

/** Largest first; ties by name. */
export function sortArbitrageRows(rows: ArbitrageRow[], sort: ArbitrageSort): ArbitrageRow[] {
  const value = SORT_VALUE[sort]
  return [...rows].sort((a, b) => value(b) - value(a) || a.name.localeCompare(b.name))
}

export function isArbitrageSort(value: unknown): value is ArbitrageSort {
  return typeof value === 'string' && (ARBITRAGE_SORTS as readonly string[]).includes(value)
}
