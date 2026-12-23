import { describe, expect, it } from 'vitest'
import { formatLoss, stabilityTrend } from '~/utils/stability'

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
})
