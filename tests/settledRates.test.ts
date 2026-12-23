import { describe, expect, it } from 'vitest'
import { findUnsettledIds } from '~~/shared/utils/settledRates'

const around = (values: number[], extra: Record<string, number> = {}) => values.map(item => ({ divine: 1, item, ...extra }))

describe('findUnsettledIds', () => {
  it('needs three snapshots with a similar price', () => {
    expect(findUnsettledIds({ divine: 1, item: 10 }, around([9, 11, 1, 1, 1]))).toEqual(['item'])
    expect(findUnsettledIds({ divine: 1, item: 10 }, around([9, 11, 12, 1, 1]))).toEqual([])
  })

  it('accepts at most double or half', () => {
    expect(findUnsettledIds({ divine: 1, item: 10 }, around([5, 20, 5]))).toEqual([])
    expect(findUnsettledIds({ divine: 1, item: 10 }, around([4.9, 20.1, 5]))).toEqual(['item'])
  })

  it('does not judge items with too few neighbours', () => {
    expect(findUnsettledIds({ divine: 1, item: 10 }, around([1, 1]))).toEqual([])
    expect(findUnsettledIds({ divine: 1, item: 10 }, [])).toEqual([])
  })

  it('compares in Divine, so a move of the reference currency does not count', () => {
    const neighbors = [1, 2, 3].map(() => ({ divine: 100, item: 10 }))
    expect(findUnsettledIds({ divine: 300, item: 30 }, neighbors)).toEqual([])
    expect(findUnsettledIds({ divine: 300, item: 10 }, neighbors)).toEqual(['item'])
  })
})
