import { describe, expect, it } from 'vitest'
import { periodChanges } from '~/utils/periodChange'

const HOUR = 60 * 60 * 1000

describe('periodChanges', () => {
  it('compares each close with the previous close', () => {
    const changes = periodChanges([
      { t: 2 * HOUR, v: 9 },
      { t: 0, v: 10 },
      { t: HOUR, v: 12 }
    ], 2 * HOUR)

    expect(changes.map(c => c.t)).toEqual([HOUR, 2 * HOUR])
    expect(changes[0]!.v).toBeCloseTo(20)
    expect(changes[1]!.v).toBeCloseTo(-25)
  })

  it('falls back to the bucket open across gaps and skips buckets without one', () => {
    const changes = periodChanges([
      { t: 0, v: 10 },
      { t: 5 * HOUR, v: 8 },
      { t: 10 * HOUR, v: 11, o: 10 }
    ], 2 * HOUR)

    expect(changes).toHaveLength(1)
    expect(changes[0]!.t).toBe(10 * HOUR)
    expect(changes[0]!.v).toBeCloseTo(10)
  })

  it('ignores non-positive and non-finite values', () => {
    const changes = periodChanges([
      { t: 0, v: 10 },
      { t: HOUR, v: 0 },
      { t: 2 * HOUR, v: Number.NaN },
      { t: 3 * HOUR, v: 15 }
    ], 4 * HOUR)

    expect(changes).toHaveLength(1)
    expect(changes[0]!.v).toBeCloseTo(50)
  })
})
