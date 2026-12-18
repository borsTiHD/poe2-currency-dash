import { describe, expect, it } from 'vitest'
import { liquidityThreshold, liquidityValue, rankMovers, snapshotChange, type MoverCandidate } from '~/utils/movers'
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
    const lines = [1, 2, 3, 4, 5, 6, 7, 8].map(v => ({ volumePrimaryValue: v }))
    expect(liquidityThreshold(lines)).toBe(3)
    expect(liquidityThreshold([{ volumePrimaryValue: 4 }, {}, {}])).toBeNull()
    expect(liquidityThreshold([])).toBeNull()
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
