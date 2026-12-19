import { describe, expect, it } from 'vitest'
import type { CurrencySeries } from '~~/shared/types/poe'
import {
  formatTargetAmount,
  invertCurrencySeries,
  normalizeTargetAmount,
  scaleCurrencySeries,
  toTargetAmount
} from '~/utils/rates'

function series(overrides: Partial<CurrencySeries> = {}): CurrencySeries {
  return {
    id: 'divine',
    name: 'Divine Orb',
    type: 'Currency',
    primaryValue: 400,
    sparkline: [380, null, 400],
    history: [
      { t: 1, v: 390, o: 380, h: 400, l: 370, n: 3 },
      { t: 2, v: 400 }
    ],
    volumeHistory: [{ t: 1, v: 1000 }],
    ...overrides
  }
}

describe('target amount', () => {
  it('normalizes valid amounts and rejects invalid ones', () => {
    expect(normalizeTargetAmount(4)).toBe(4)
    expect(normalizeTargetAmount('4')).toBe(4)
    expect(normalizeTargetAmount(1.234)).toBe(1.23)
    expect(normalizeTargetAmount(0)).toBeNull()
    expect(normalizeTargetAmount(-1)).toBeNull()
    expect(normalizeTargetAmount('')).toBeNull()
    expect(normalizeTargetAmount(Number.NaN)).toBeNull()
    expect(normalizeTargetAmount(0.001)).toBeNull()
    expect(normalizeTargetAmount(1e9)).toBeNull()
  })

  it('formats amounts with up to two decimals', () => {
    expect(formatTargetAmount(4)).toBe('4')
    expect(formatTargetAmount(0.5)).toBe('0.5')
    expect(formatTargetAmount(1500)).toBe('1,500')
  })

  it('converts a rate into units of the target bundle', () => {
    expect(toTargetAmount(400, 1, 4)).toBe(100)
    expect(toTargetAmount(400, 1, 0)).toBeNull()
  })

  it('scales values, sparkline and OHLC history but not volume', () => {
    const scaled = scaleCurrencySeries(series(), 1 / 4)
    expect(scaled.primaryValue).toBe(100)
    expect(scaled.sparkline).toEqual([95, null, 100])
    expect(scaled.history).toEqual([
      { t: 1, v: 97.5, o: 95, h: 100, l: 92.5, n: 3 },
      { t: 2, v: 100 }
    ])
    expect(scaled.volumeHistory).toEqual([{ t: 1, v: 1000 }])
  })

  it('returns the same series for a factor of 1', () => {
    const base = series()
    expect(scaleCurrencySeries(base, 1)).toBe(base)
  })

  it('yields items per target bundle after inversion', () => {
    const inverted = invertCurrencySeries(scaleCurrencySeries(series({ primaryValue: 0.5 }), 1 / 4))
    expect(inverted.primaryValue).toBe(8)
  })
})
