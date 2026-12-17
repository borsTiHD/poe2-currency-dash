import { describe, expect, it } from 'vitest'
import { SNAPSHOT_DAY_MS } from '~~/shared/types/constants'
import {
  aggregateAveragePoints,
  aggregateOhlcPoints,
  resolveAutoResolutionMinutes
} from '~~/server/utils/historyAggregate'

describe('auto history resolution', () => {
  it('keeps short spans raw and scales long spans up', () => {
    expect(resolveAutoResolutionMinutes(1 * SNAPSHOT_DAY_MS)).toBeNull()
    expect(resolveAutoResolutionMinutes(3.5 * SNAPSHOT_DAY_MS)).toBeNull()
    expect(resolveAutoResolutionMinutes(4 * SNAPSHOT_DAY_MS)).toBe(240)
    expect(resolveAutoResolutionMinutes(45 * SNAPSHOT_DAY_MS)).toBe(240)
    expect(resolveAutoResolutionMinutes(46 * SNAPSHOT_DAY_MS)).toBe(1440)
    expect(resolveAutoResolutionMinutes(400 * SNAPSHOT_DAY_MS)).toBe(1440)
    expect(resolveAutoResolutionMinutes(401 * SNAPSHOT_DAY_MS)).toBe(10080)
  })

  it('handles invalid spans as raw', () => {
    expect(resolveAutoResolutionMinutes(Number.NaN)).toBeNull()
  })
})

describe('OHLC aggregation', () => {
  it('groups points into aligned buckets with open/high/low/close', () => {
    const hour = 60 * 60 * 1000
    const base = 0
    const points = [
      { t: base + 10, v: 10 },
      { t: base + 20, v: 12 },
      { t: base + 50, v: 8 },
      { t: base + hour + 5, v: 20 },
      { t: base + hour + 15, v: 18 }
    ]
    const result = aggregateOhlcPoints(points, 60)
    expect(result).toHaveLength(2)
    expect(result[0]).toEqual({ t: base, v: 8, o: 10, h: 12, l: 8 })
    expect(result[1]).toEqual({ t: base + hour, v: 18, o: 20, h: 20, l: 18 })
  })

  it('skips invalid points', () => {
    expect(aggregateOhlcPoints([
      { t: 0, v: Number.NaN },
      { t: 1, v: 0 },
      { t: 2, v: 5 }
    ], 60)).toEqual([{ t: 0, v: 5, o: 5, h: 5, l: 5 }])
  })
})

describe('average volume aggregation', () => {
  it('averages values per aligned bucket', () => {
    const hour = 60 * 60 * 1000
    const points = [
      { t: 10, v: 10 },
      { t: 20, v: 20 },
      { t: hour + 5, v: 30 }
    ]
    expect(aggregateAveragePoints(points, 60)).toEqual([
      { t: 0, v: 15 },
      { t: hour, v: 30 }
    ])
  })

  it('returns empty for invalid input', () => {
    expect(aggregateAveragePoints([{ t: 0, v: -1 }], 60)).toEqual([])
  })
})
