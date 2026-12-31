import { describe, expect, it } from 'vitest'
import { isFinitePositive, isRecord, median } from '~~/shared/utils/values'

describe('shared value helpers', () => {
  it('recognizes positive numbers and plain records', () => {
    expect([1, 0.1, 0, -1, Number.NaN, Infinity, '1', null].map(isFinitePositive)).toEqual([true, true, false, false, false, false, false, false])
    expect([{}, { a: 1 }, [], null, 'a', undefined].map(isRecord)).toEqual([true, true, false, false, false, false])
  })

  it('takes the middle of unsorted values without changing them', () => {
    const values = [10, 1, 2]
    expect(median(values)).toBe(2)
    expect(values).toEqual([10, 1, 2])
    expect(median([4, 1, 3, 2])).toBe(2.5)
    expect(median([])).toBeNaN()
  })
})
