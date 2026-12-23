import { describe, expect, it } from 'vitest'
import type { CurrencySeries } from '~~/shared/types/poe'
import { buildTradeRecommendation } from '~/utils/tradeRecommendation'
import { invertCurrencySeries } from '~/utils/rates'

function series(overrides: Partial<CurrencySeries> & { id: string, name: string }): CurrencySeries {
  return {
    type: 'Currency',
    primaryValue: 1,
    sparkline: [],
    history: [],
    volumeHistory: [],
    ...overrides
  }
}

describe('trade recommendation', () => {
  it('picks the strongest trend in target-per-selected direction when not inverted', () => {
    const target = { id: 'divine', name: 'Divine Orb' }
    const result = buildTradeRecommendation([
      series({ id: 'exalted', name: 'Exalted Orb', primaryValue: 0.005, sparkline: [100, 110], external: true }),
      series({ id: 'chaos', name: 'Chaos Orb', primaryValue: 0.04, sparkline: [100, 120], external: true })
    ], { invertRate: false, target })

    expect(result).toMatchObject({
      coinId: 'chaos',
      coinName: 'Chaos Orb',
      targetName: 'Divine Orb',
      rate: 0.04,
      from: { id: 'chaos', name: 'Chaos Orb' },
      to: { id: 'divine', name: 'Divine Orb' }
    })
    expect(result?.change).toBeCloseTo(20)
    expect(result?.sparkline).toEqual([100, 120])
  })

  it('reverses direction and ranking when inverted', () => {
    const target = { id: 'divine', name: 'Divine Orb' }
    const displayed = [
      series({ id: 'exalted', name: 'Exalted Orb', primaryValue: 0.005, sparkline: [0.005, 0.0055], external: true }),
      series({ id: 'chaos', name: 'Chaos Orb', primaryValue: 0.04, sparkline: [0.04, 0.036], external: true })
    ].map(invertCurrencySeries)
    const result = buildTradeRecommendation(displayed, { invertRate: true, target })

    expect(result?.coinId).toBe('chaos')
    expect(result?.from).toEqual({ id: 'divine', name: 'Divine Orb' })
    expect(result?.to).toEqual({ id: 'chaos', name: 'Chaos Orb' })
    expect(result?.rate).toBe(25)
    expect(result?.change).toBeCloseTo((1 / 0.036 - 1 / 0.04) / (1 / 0.04) * 100)
  })

  it('uses snapshot range change for non-7d ranges', () => {
    const target = { id: 'divine', name: 'Divine Orb' }
    const result = buildTradeRecommendation([
      series({
        id: 'chaos',
        name: 'Chaos Orb',
        primaryValue: 0.05,
        history: [
          { t: 1, v: 0.04, o: 0.04 },
          { t: 2, v: 0.05, o: 0.045 }
        ]
      })
    ], { invertRate: false, target })

    expect(result?.change).toBeCloseTo(25)
  })

  it('skips the target, series without trend data, and returns null when empty', () => {
    const target = { id: 'divine', name: 'Divine Orb' }
    expect(buildTradeRecommendation([
      series({ id: 'divine', name: 'Divine Orb', sparkline: [1, 2], external: true }),
      series({ id: 'chaos', name: 'Chaos Orb', sparkline: [100], external: true })
    ], { invertRate: false, target })).toBeNull()
    expect(buildTradeRecommendation([], { invertRate: false, target })).toBeNull()
  })

  it('returns the least negative trend when nothing gained', () => {
    const target = { id: 'divine', name: 'Divine Orb' }
    const result = buildTradeRecommendation([
      series({ id: 'exalted', name: 'Exalted Orb', primaryValue: 0.005, sparkline: [100, 80], external: true }),
      series({ id: 'chaos', name: 'Chaos Orb', primaryValue: 0.04, sparkline: [100, 95], external: true })
    ], { invertRate: false, target })

    expect(result?.coinId).toBe('chaos')
    expect(result?.change).toBeCloseTo(-5)
  })
})
