import type { CurrencyPoint } from '~~/shared/types/poe'
import type { TimedValue } from '~/utils/indicators'
import { isFinitePositive } from '~~/shared/utils/values'

/**
 * Percent change per bucket: close vs. the previous bucket's close when it lies within `maxGapMs`,
 * otherwise close vs. the bucket's own open (if aggregated). Matches the candle bodies of `buildCandles`.
 */
export function periodChanges(points: readonly CurrencyPoint[], maxGapMs: number): TimedValue[] {
  const sorted = points
    .filter(p => Number.isFinite(p.t) && isFinitePositive(p.v))
    .sort((a, b) => a.t - b.t)
  const out: TimedValue[] = []
  let prev: CurrencyPoint | null = null

  for (const p of sorted) {
    const linked = prev !== null && p.t - prev.t <= maxGapMs
    const base = linked ? prev!.v : (isFinitePositive(p.o) ? p.o : null)
    if (base !== null) out.push({ t: p.t, v: (p.v / base - 1) * 100 })
    prev = p
  }

  return out
}
