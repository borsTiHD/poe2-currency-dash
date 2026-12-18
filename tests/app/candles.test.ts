import { describe, expect, it } from 'vitest'
import { buildCandles, flatCandleShare } from '~/utils/candles'

const HOUR = 60 * 60 * 1000

describe('buildCandles', () => {
  it('opens raw snapshot candles at the previous close', () => {
    const candles = buildCandles([
      { t: 2 * HOUR, v: 12 },
      { t: 0, v: 10 },
      { t: HOUR, v: 11 }
    ], 2 * HOUR)

    expect(candles.get(0)).toEqual({ t: 0, o: 10, h: 10, l: 10, c: 10 })
    expect(candles.get(HOUR)).toEqual({ t: HOUR, o: 10, h: 11, l: 10, c: 11 })
    expect(candles.get(2 * HOUR)).toEqual({ t: 2 * HOUR, o: 11, h: 12, l: 11, c: 12 })
  })

  it('does not link candles across gaps larger than the limit', () => {
    const candles = buildCandles([
      { t: 0, v: 10 },
      { t: 5 * HOUR, v: 8 }
    ], 2 * HOUR)

    expect(candles.get(5 * HOUR)).toEqual({ t: 5 * HOUR, o: 8, h: 8, l: 8, c: 8 })
  })

  it('keeps aggregated high/low and widens them to the linked open', () => {
    const candles = buildCandles([
      { t: 0, v: 10, o: 9, h: 11, l: 9 },
      { t: 4 * HOUR, v: 12, o: 10.5, h: 12.5, l: 10.5 }
    ], 8 * HOUR)

    expect(candles.get(0)).toEqual({ t: 0, o: 9, h: 11, l: 9, c: 10 })
    expect(candles.get(4 * HOUR)).toEqual({ t: 4 * HOUR, o: 10, h: 12.5, l: 10, c: 12 })
  })

  it('skips invalid points', () => {
    const candles = buildCandles([
      { t: 0, v: 0 },
      { t: HOUR, v: Number.NaN },
      { t: 2 * HOUR, v: 5 }
    ], 2 * HOUR)

    expect([...candles.keys()]).toEqual([2 * HOUR])
  })
})

describe('flatCandleShare', () => {
  it('returns the share of candles without a price range', () => {
    const candles = buildCandles([
      { t: 0, v: 10 },
      { t: HOUR, v: 10 },
      { t: 2 * HOUR, v: 11 },
      { t: 3 * HOUR, v: 11 }
    ], 2 * HOUR)

    expect(flatCandleShare(candles.values())).toBe(0.75)
    expect(flatCandleShare([])).toBe(0)
  })
})
