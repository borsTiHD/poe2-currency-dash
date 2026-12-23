import { describe, expect, it } from 'vitest'
import type { GggStabilityReference } from '~~/shared/types/poe'
import { formatLoss, stabilityPriceUnit, stabilityTrend } from '~/utils/stability'

describe('stability display', () => {
  it('separates calm from rising and falling items', () => {
    expect(stabilityTrend(10)).toBe('calm')
    expect(stabilityTrend(-10)).toBe('calm')
    expect(stabilityTrend(10.1)).toBe('rising')
    expect(stabilityTrend(-10.1)).toBe('falling')
  })

  it('shows losses with a sign, but never "-0.0%"', () => {
    expect(formatLoss(7.42)).toBe('-7.4%')
    expect(formatLoss(0)).toBe('0.0%')
    expect(formatLoss(0.04)).toBe('0.0%')
  })

  it('shows prices in the target when it is a main currency, else in Divine', () => {
    const metrics = { drawdown: 0, belowHigh: 0, worstDay: 0, change: 0 }
    const references: GggStabilityReference[] = [
      { id: 'divine', against: 'chaos', price: 40, ...metrics },
      { id: 'exalted', against: 'divine', price: 0.005, ...metrics }
    ]
    expect(stabilityPriceUnit('exalted', references)).toEqual({ id: 'exalted', inDivine: 0.005 })
    expect(stabilityPriceUnit('divine', references)).toEqual({ id: 'divine', inDivine: 1 })
    expect(stabilityPriceUnit('chaos', references)).toEqual({ id: 'divine', inDivine: 1 })
    expect(stabilityPriceUnit('annul', references)).toEqual({ id: 'divine', inDivine: 1 })
  })
})
