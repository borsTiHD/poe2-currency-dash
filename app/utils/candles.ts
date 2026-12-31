import type { CurrencyPoint } from '~~/shared/types/poe'
import { isFinitePositive } from '~~/shared/utils/values'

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
