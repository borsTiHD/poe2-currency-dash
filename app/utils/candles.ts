import type { CurrencyPoint } from '~~/shared/types/poe'
import { isFinitePositive } from '~~/shared/utils/values'
import { nextBucketStart, type ChartInterval, type TimeWindow } from '~/utils/chartInterval'

export interface Candle {
  t: number
  o: number
  h: number
  l: number
  c: number
}

export function buildCandles(points: CurrencyPoint[], maxGapMs: number): Map<number, Candle> {
  const sorted = points
    .filter(p => Number.isFinite(p.t) && isFinitePositive(p.v))
    .sort((a, b) => a.t - b.t)
  const out = new Map<number, Candle>()
  let prev: CurrencyPoint | null = null

  for (const p of sorted) {
    const linked = prev !== null && p.t - prev.t <= maxGapMs
    const open = linked ? prev!.v : (isFinitePositive(p.o) ? p.o : p.v)
    const high = Math.max(open, p.v, isFinitePositive(p.h) ? p.h : p.v)
    const low = Math.min(open, p.v, isFinitePositive(p.l) ? p.l : p.v)
    out.set(p.t, { t: p.t, o: open, h: high, l: low, c: p.v })
    prev = p
  }

  return out
}

export function flatCandleShare(candles: Iterable<Candle>, epsilon = 1e-9): number {
  let total = 0
  let flat = 0
  for (const candle of candles) {
    total += 1
    if (Math.abs(candle.h - candle.l) <= epsilon * Math.max(1, candle.h)) flat += 1
  }
  return total ? flat / total : 0
}

/** Limits of the y axis for the candles (and Bollinger bands) in view, with a small margin. */
export function candleAxisBounds(options: {
  candles: Candle[]
  bands: Array<{ t: number, upper: number, lower: number }>
  interval: ChartInterval
  visible: TimeWindow | null
  logScale: boolean
}): { min: number, max: number } | null {
  const { interval, visible } = options
  const inView = (t: number) => !visible || (t <= visible.max && nextBucketStart(t, interval) >= visible.min)
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  for (const candle of options.candles) {
    if (!inView(candle.t)) continue
    for (const value of [candle.h, candle.l]) {
      if (!isFinitePositive(value)) continue
      min = Math.min(min, value)
      max = Math.max(max, value)
    }
  }
  for (const band of options.bands) {
    if (!inView(band.t)) continue
    if (isFinitePositive(band.upper)) max = Math.max(max, band.upper)
    if (isFinitePositive(band.lower)) min = Math.min(min, band.lower)
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null
  if (options.logScale) {
    const pad = Math.max(min * 0.02, 1e-9)
    return { min: Math.max(1e-9, min - pad), max: max + pad }
  }
  const pad = max === min ? max * 0.05 : (max - min) * 0.05
  return { min: Math.max(0, min - pad), max: max + pad }
}
