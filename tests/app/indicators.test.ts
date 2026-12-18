import { describe, expect, it } from 'vitest'
import {
  bollingerBands,
  indicatorMinCandles,
  parseIndicators,
  rsi,
  serializeIndicators,
  volatility
} from '~/utils/indicators'

const series = (values: number[]) => values.map((v, i) => ({ t: i * 1000, v }))

// Classic RSI example (Wilder, 14 periods), as used in common reference tables.
const RSI_CLOSES = [
  44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.10, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28,
  46.28, 46.00, 46.03, 46.41, 46.22, 45.64
]

describe('parseIndicators', () => {
  it('keeps known indicators in canonical order', () => {
    expect(parseIndicators('rsi, MA,foo,rsi')).toEqual(['ma', 'rsi'])
    expect(parseIndicators(['bollinger', 'volatility'])).toEqual(['bollinger', 'volatility'])
    expect(parseIndicators(undefined)).toEqual([])
    expect(serializeIndicators(['volatility', 'ma'])).toBe('ma,volatility')
    expect(indicatorMinCandles('rsi')).toBe(15)
  })
})

describe('bollingerBands', () => {
  it('computes mean ± k population standard deviations', () => {
    const bands = bollingerBands(series([2, 4, 4, 4, 5, 5, 7, 9]), 8, 2)
    expect(bands).toHaveLength(1)
    expect(bands[0]).toMatchObject({ t: 7000, mid: 5 })
    expect(bands[0]!.upper).toBeCloseTo(9)
    expect(bands[0]!.lower).toBeCloseTo(1)
  })

  it('rolls the window and collapses on flat input', () => {
    const bands = bollingerBands(series([1, 1, 1, 3]), 3, 2)
    expect(bands.map(b => b.mid)).toEqual([1, 5 / 3])
    expect(bands[0]!.upper).toBe(1)
    expect(bands[1]!.upper - bands[1]!.mid).toBeCloseTo(2 * Math.sqrt(8 / 9))
    expect(bollingerBands(series([1, 2]), 3)).toEqual([])
  })
})

describe('rsi', () => {
  it('matches the classic Wilder reference values', () => {
    const values = rsi(series(RSI_CLOSES), 14)
    expect(values).toHaveLength(6)
    expect(values[0]!.t).toBe(14_000)
    // The published table rounds the intermediate averages, so values differ by < 0.1.
    const reference = [70.53, 66.32, 66.55, 69.41, 66.36, 57.97]
    values.forEach((point, index) => expect(Math.abs(point.v - reference[index]!)).toBeLessThan(0.1))
  })

  it('handles flat, only-rising and too-short input', () => {
    expect(rsi(series([5, 5, 5, 5]), 3).map(p => p.v)).toEqual([50])
    expect(rsi(series([1, 2, 3, 4, 5]), 3).map(p => p.v)).toEqual([100, 100])
    expect(rsi(series([1, 2, 3]), 3)).toEqual([])
  })
})

describe('volatility', () => {
  it('is the sample std dev of log returns in percent', () => {
    expect(volatility(series([100, 100, 100, 100]), 3).map(p => p.v)).toEqual([0])
    const values = volatility(series([100, 110, 100, 110]), 3)
    const up = Math.log(1.1)
    const down = Math.log(100 / 110)
    const mean = (2 * up + down) / 3
    const expected = Math.sqrt(((up - mean) ** 2 * 2 + (down - mean) ** 2) / 2) * 100
    expect(values).toHaveLength(1)
    expect(values[0]!.t).toBe(3000)
    expect(values[0]!.v).toBeCloseTo(expected)
    expect(volatility(series([1, 2]), 3)).toEqual([])
  })

  it('is invariant to inverting the rate', () => {
    const closes = [3, 3.3, 2.9, 3.1, 3.6, 3.4]
    const direct = volatility(series(closes), 3).map(p => p.v)
    const inverted = volatility(series(closes.map(v => 1 / v)), 3).map(p => p.v)
    direct.forEach((value, index) => expect(inverted[index]).toBeCloseTo(value))
  })
})
