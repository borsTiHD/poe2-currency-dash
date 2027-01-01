import { describe, expect, it } from 'vitest'
import { compareCosts, convertCost, costRates, costUnit, sumCosts } from '~/utils/gearCosts'
import type { GearCost } from '~/utils/gearStore'

/** 1 Divine = 200 Exalted = 25 Chaos, so 1 Chaos = 8 Exalted; 1 Exalted = 50 Augmentation. */
const rates = costRates({
  core: { primary: 'divine', rates: { exalted: 200, chaos: 25 }, items: [] },
  lines: [{ id: 'divine', primaryValue: 1 }, { id: 'aug', primaryValue: 0.0001 }, { id: 'broken', primaryValue: 0 }]
} as unknown as Parameters<typeof costRates>[0])
const cost = (amount: number, currency: string): GearCost => ({ amount, currency })

describe('costs in another currency', () => {
  it('converts with the rates of the league, checked by hand', () => {
    expect(convertCost(cost(3, 'chaos'), 'exalted', rates)).toBeCloseTo(24)
    expect(convertCost(cost(10, 'exalted'), 'divine', rates)).toBeCloseTo(0.05)
    expect(convertCost(cost(100, 'aug'), 'exalted', rates)).toBeCloseTo(2)
    expect(convertCost(cost(7, 'gcp'), 'gcp', rates)).toBe(7)
    for (const currency of ['gcp', 'broken']) expect(convertCost(cost(7, currency), 'divine', rates)).toBeNull()
    expect(costRates(undefined).size).toBe(0)
  })

  it('takes a currency in which the numbers can be read', () => {
    expect(costUnit([cost(3, 'gcp'), cost(4, 'gcp')], rates, 'divine')).toBe('gcp')
    expect(costUnit([cost(3, 'divine'), cost(4, 'exalted')], rates, 'divine')).toBe('divine')
    // 0.12 and 0.05 Divine say little.
    expect(costUnit([cost(3, 'chaos'), cost(10, 'exalted')], rates, 'divine')).toBe('chaos')
    expect(costUnit([cost(10, 'aug'), cost(0.5, 'exalted')], rates, 'divine')).toBe('exalted')
    expect(costUnit([cost(3, 'divine'), cost(4, 'exalted')], rates, 'exalted')).toBe('exalted')
    expect(costUnit([], rates, 'divine')).toBeUndefined()
    expect(costUnit([cost(3, 'divine'), cost(4, 'exalted')], new Map(), 'divine')).toBeUndefined()
  })
})

describe('comparing costs', () => {
  it('shows both in one currency with the difference', () => {
    const result = compareCosts([cost(3, 'chaos')], cost(10, 'exalted'), rates, 'divine')
    expect(result).toMatchObject({ before: cost(3, 'chaos'), after: { currency: 'chaos' }, difference: { currency: 'chaos' }, converted: true })
    expect([result.after!.amount, result.difference!.amount]).toEqual([expect.closeTo(1.25), expect.closeTo(-1.75)])
    expect(compareCosts([cost(10, 'gcp')], cost(12, 'gcp'), new Map(), 'divine')).toEqual({ before: cost(10, 'gcp'), after: cost(12, 'gcp'), difference: cost(2, 'gcp'), converted: false, unknown: [] })
  })

  it('adds up what goes together, and never fills in what is missing', () => {
    expect(compareCosts([cost(1, 'divine'), cost(25, 'chaos')], cost(3, 'divine'), rates, 'divine')).toMatchObject({ before: cost(2, 'divine'), difference: cost(1, 'divine') })
    for (const [before, after] of [[[undefined], cost(1, 'divine')], [[cost(1, 'divine'), undefined], cost(1, 'divine')], [[cost(1, 'divine')], undefined], [[], cost(1, 'divine')]] as const) {
      expect(compareCosts([...before], after, rates, 'divine')).toEqual({ converted: false, unknown: [] })
    }
    expect(compareCosts([cost(1, 'gcp')], cost(1, 'divine'), rates, 'divine')).toEqual({ converted: false, unknown: ['gcp'] })
    expect(compareCosts([cost(1, 'chaos')], cost(1, 'divine'), new Map(), 'divine')).toEqual({ converted: false, unknown: [] })
  })
})

describe('what was spent', () => {
  it('adds up per currency and in one', () => {
    const sum = sumCosts([cost(10, 'exalted'), cost(2, 'divine'), cost(30, 'exalted'), cost(5, 'chaos')], rates, 'divine')
    expect(sum).toMatchObject({ converted: true, unknown: [], total: { currency: 'divine' } })
    // 2 + 5 / 25 + 40 / 200
    expect(sum.total!.amount).toBeCloseTo(2.4)
    expect([...sum.parts].sort((a, b) => a.amount - b.amount)).toEqual([cost(2, 'divine'), cost(5, 'chaos'), cost(40, 'exalted')])
    expect(sum.parts[0]).toEqual(cost(2, 'divine'))
  })

  it('has no total when a rate is missing', () => {
    expect(sumCosts([cost(1, 'gcp'), cost(2, 'divine')], rates, 'divine')).toEqual({ parts: [cost(2, 'divine'), cost(1, 'gcp')], converted: false, unknown: ['gcp'] })
    expect(sumCosts([cost(1, 'chaos'), cost(2, 'divine')], new Map(), 'divine')).toMatchObject({ converted: false, unknown: [] })
    expect(sumCosts([cost(1, 'gcp'), cost(2, 'gcp')], new Map(), 'divine')).toMatchObject({ total: cost(3, 'gcp'), converted: false })
    expect(sumCosts([], rates, 'divine')).toEqual({ parts: [], converted: false, unknown: [] })
  })
})
