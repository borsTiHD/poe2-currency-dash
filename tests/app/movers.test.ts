import { describe, expect, it } from 'vitest'
import { gggLiquidityValue, illiquidFlags, liquidityThreshold, liquidityValue, pickLiquidity, rankMovers, snapshotChange, type MoverCandidate } from '~/utils/movers'
import type { ResolvedLine } from '~/utils/rates'

function line(id: string, overrides: Partial<ResolvedLine> = {}): ResolvedLine {
  return { id, name: id, type: 'Currency', primaryValue: 1, sparkline: [], ...overrides }
}

function candidate(id: string, change: number | undefined, overrides: Partial<ResolvedLine> = {}): MoverCandidate {
  return { line: line(id, overrides), change, rate: 1 }
}

describe('snapshotChange', () => {
  const movers = {
    start: { t: 1, rates: { divine: 1, exalted: 0.004, chaos: 0.02 } },
    end: { t: 2, rates: { divine: 1, exalted: 0.005, chaos: 0.02 } }
  }

  it('compares the cross-rate against the target at both snapshots', () => {
    expect(snapshotChange(movers, 'exalted', 'divine', false)).toBeCloseTo(25)
    expect(snapshotChange(movers, 'chaos', 'exalted', false)).toBeCloseTo(-20)
  })

  it('flips the direction when the rate is inverted', () => {
    expect(snapshotChange(movers, 'exalted', 'divine', true)).toBeCloseTo(-20)
  })

  it('returns undefined when a value or snapshot is missing', () => {
    expect(snapshotChange(movers, 'mirror', 'divine', false)).toBeUndefined()
    expect(snapshotChange({ start: null, end: null }, 'exalted', 'divine', false)).toBeUndefined()
    expect(snapshotChange(undefined, 'exalted', 'divine', false)).toBeUndefined()
  })
})

describe('liquidity', () => {
  it('uses traded volume first, then listing count', () => {
    expect(liquidityValue({ volumePrimaryValue: 5, listingCount: 100 })).toBe(5)
    expect(liquidityValue({ listingCount: 100 })).toBe(100)
    expect(liquidityValue({})).toBeUndefined()
  })

  it('returns the lower quartile and skips categories without enough liquidity data', () => {
    expect(liquidityThreshold([1, 2, 3, 4, 5, 6, 7, 8])).toBe(3)
    expect(liquidityThreshold([4, undefined, undefined])).toBeNull()
    expect(liquidityThreshold([])).toBeNull()
  })

  it('values the GGG supply at the price and treats rarely traded items as illiquid', () => {
    const ggg = {
      coveredHours: 24,
      stats: {
        'Currency:cheap': { stock: 1000, tradedHours: 24, swing: null },
        'Currency:rare': { stock: 1000, tradedHours: 11, swing: null },
        'Currency:none': { stock: null, tradedHours: 0, swing: null }
      }
    }
    expect(gggLiquidityValue(ggg, 'Currency:cheap', 0.01)).toBeCloseTo(10)
    expect(gggLiquidityValue(ggg, 'Currency:rare', 5)).toBe(0)
    expect(gggLiquidityValue(ggg, 'Currency:none', 5)).toBeUndefined()
    expect(gggLiquidityValue(ggg, 'Currency:missing', 5)).toBeUndefined()
    expect(gggLiquidityValue(ggg, 'Currency:cheap', null)).toBeUndefined()
    expect(gggLiquidityValue(undefined, 'Currency:cheap', 5)).toBeUndefined()
  })

  it('uses one source per category and falls back without enough GGG data', () => {
    expect(pickLiquidity([{ ggg: 5, provider: 1 }, { ggg: undefined, provider: 2 }])).toEqual([5, undefined])
    expect(pickLiquidity([{ ggg: 5, provider: 1 }, { ggg: undefined, provider: 2 }, { ggg: undefined, provider: 3 }])).toEqual([1, 2, 3])
  })

  it('hides items without liquidity even when the bound is 0', () => {
    expect(illiquidFlags([0, 0, 4, 5].map(ggg => ({ ggg, provider: 1 })))).toEqual([true, true, false, false])
  })
})

describe('rankMovers', () => {
  it('splits rising and falling entries, sorted by strength and capped', () => {
    const result = rankMovers([
      candidate('a', 5),
      candidate('b', 20),
      candidate('c', -3),
      candidate('d', -15),
      candidate('e', 0),
      candidate('f', undefined),
      candidate('g', 12)
    ], { liquidOnly: false, limit: 2 })
    expect(result.rising.map(e => e.id)).toEqual(['b', 'g'])
    expect(result.falling.map(e => e.id)).toEqual(['d', 'c'])
    expect(result.ranked).toBe(6)
    expect(result.hiddenIlliquid).toBe(0)
  })

  it('replaces entries without a settled price and names only those that would have been listed', () => {
    const result = rankMovers([
      candidate('spike', 900),
      candidate('b', 20),
      candidate('c', 10),
      candidate('d', 5),
      candidate('small', 1),
      candidate('drop', -90),
      candidate('e', -5)
    ], { liquidOnly: false, limit: 2, unsettledIds: new Set(['spike', 'small', 'drop']) })
    expect(result.rising.map(e => e.id)).toEqual(['b', 'c'])
    expect(result.falling.map(e => e.id)).toEqual(['e'])
    expect(result.unsettled.map(e => e.id)).toEqual(['spike', 'drop'])
  })

  it('lists outliers marked when they are shown', () => {
    const result = rankMovers([candidate('spike', 900), candidate('b', 20), candidate('c', 10)], {
      liquidOnly: false,
      limit: 2,
      unsettledIds: new Set(['spike']),
      showOutliers: true
    })
    expect(result.rising.map(e => [e.id, Boolean(e.unsettled)])).toEqual([['spike', true], ['b', false]])
    expect(result.unsettled.map(e => e.id)).toEqual(['spike'])
  })

  it('excludes the target and hides illiquid entries when requested', () => {
    const candidates = [
      candidate('target', 50, { volumePrimaryValue: 100 }),
      candidate('thin', 80, { volumePrimaryValue: 1 }),
      candidate('none', 70),
      candidate('liquid', 10, { volumePrimaryValue: 50 }),
      candidate('liquid2', -10, { volumePrimaryValue: 60 }),
      candidate('liquid3', 4, { volumePrimaryValue: 40 })
    ]
    const filtered = rankMovers(candidates, { liquidOnly: true, excludeId: 'target' })
    expect(filtered.rising.map(e => e.id)).toEqual(['liquid', 'liquid3'])
    expect(filtered.falling.map(e => e.id)).toEqual(['liquid2'])
    expect(filtered.hiddenIlliquid).toBe(2)

    const unfiltered = rankMovers(candidates, { liquidOnly: false, excludeId: 'target' })
    expect(unfiltered.rising[0]!.id).toBe('thin')
  })
})
