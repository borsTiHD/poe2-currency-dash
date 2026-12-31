import type { CurrencyPoint, CurrencySeries } from '~~/shared/types/poe'
import { isFinitePositive } from '~~/shared/utils/values'

function percentOf(value: number, base: number): number {
  return (value / base - 1) * 100
}

/**
 * Series as percent change since its first value, so items of very different prices share one axis.
 * The base is the same as in `seriesForRange` (open of the first point, first sparkline value), so the
 * last point equals the change shown next to the item.
 */
export function toPercentSeries(series: CurrencySeries): CurrencySeries {
  const sparkBase = series.sparkline.find(isFinitePositive)
  const points = series.history.filter(point => isFinitePositive(point.v))
  const first = points[0]
  const base = first ? (isFinitePositive(first.o) ? first.o : first.v) : undefined
  return {
    ...series,
    sparkline: sparkBase === undefined
      ? []
      : series.sparkline.map(value => isFinitePositive(value) ? percentOf(value, sparkBase) : null),
    history: base === undefined ? [] : points.map(point => percentPoint(point, base))
  }
}

function percentPoint(point: CurrencyPoint, base: number): CurrencyPoint {
  const out: CurrencyPoint = { t: point.t, v: percentOf(point.v, base) }
  if (point.o !== undefined) out.o = percentOf(point.o, base)
  if (point.h !== undefined) out.h = percentOf(point.h, base)
  if (point.l !== undefined) out.l = percentOf(point.l, base)
  if (point.n !== undefined) out.n = point.n
  if (point.g !== undefined) out.g = point.g
  return out
}
