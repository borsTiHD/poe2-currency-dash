import { afterAll, describe, expect, it } from 'vitest'
import {
  aggregateToInterval,
  availableIntervals,
  averageToInterval,
  bucketCoverage,
  bucketGrid,
  bucketStart,
  isChartIntervalSetting,
  isIntervalUsable,
  movingAverage,
  nextBucketStart,
  pickAutoInterval,
  resolveInterval,
  timeTicks
} from '~/utils/chartInterval'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const originalTz = process.env.TZ
process.env.TZ = 'Europe/Berlin'

afterAll(() => {
  process.env.TZ = originalTz
})

function local(iso: string): number {
  return new Date(iso).getTime()
}

describe('local interval buckets', () => {
  it('aligns hour buckets to local hours', () => {
    expect(bucketStart(local('2026-12-18T13:45:00'), '4h')).toBe(local('2026-12-18T12:00:00'))
    expect(bucketStart(local('2026-12-18T13:45:00'), '1h')).toBe(local('2026-12-18T13:00:00'))
  })

  it('aligns day and week buckets to local midnight and Monday', () => {
    expect(bucketStart(local('2026-12-18T00:30:00'), '1d')).toBe(local('2026-12-18T00:00:00'))
    expect(bucketStart(local('2026-12-18T13:00:00'), '1w')).toBe(local('2026-12-14T00:00:00'))
  })

  it('keeps daily buckets on local midnight across daylight saving changes', () => {
    const start = local('2026-03-29T00:00:00')
    const next = nextBucketStart(start, '1d')
    expect(next).toBe(local('2026-03-30T00:00:00'))
    expect(next - start).toBe(23 * HOUR)
  })

  it('builds a grid covering the window', () => {
    const grid = bucketGrid(local('2026-12-18T01:30:00'), local('2026-12-18T09:00:00'), '4h')
    expect(grid).toEqual([
      local('2026-12-18T00:00:00'),
      local('2026-12-18T04:00:00'),
      local('2026-12-18T08:00:00')
    ])
  })
})

describe('interval selection', () => {
  it('validates settings', () => {
    expect(isChartIntervalSetting('auto')).toBe(true)
    expect(isChartIntervalSetting('1d')).toBe(true)
    expect(isChartIntervalSetting('3h')).toBe(false)
  })

  it('offers intervals no finer than the snapshot cadence', () => {
    expect(availableIntervals(60)[0]).toBe('1h')
    expect(availableIntervals(15)[0]).toBe('1h')
    expect(availableIntervals(180)[0]).toBe('4h')
  })

  it('picks fewer, wider candles than line points', () => {
    expect(pickAutoInterval(DAY, 'candles')).toBe('1h')
    expect(pickAutoInterval(3 * DAY, 'candles')).toBe('2h')
    expect(pickAutoInterval(30 * DAY, 'candles')).toBe('12h')
    expect(pickAutoInterval(90 * DAY, 'candles')).toBe('1d')
    expect(pickAutoInterval(90 * DAY, 'line')).toBe('12h')
    expect(pickAutoInterval(7 * DAY, 'candles')).toBe('4h')
  })

  it('falls back to auto when a fixed interval would create too many buckets', () => {
    expect(isIntervalUsable(125 * DAY, '1h')).toBe(false)
    expect(resolveInterval('1h', 125 * DAY, 'candles', availableIntervals(60))).toBe('1d')
    expect(resolveInterval('4h', 30 * DAY, 'candles', availableIntervals(60))).toBe('4h')
  })
})

describe('aggregation', () => {
  it('combines base points into OHLC buckets with snapshot counts', () => {
    const base = local('2026-12-18T00:00:00')
    const result = aggregateToInterval([
      { t: base + 2 * HOUR, v: 12 },
      { t: base, v: 10, o: 9, h: 11, l: 9, n: 4 },
      { t: base + HOUR, v: 8 },
      { t: base + 5 * HOUR, v: 7 }
    ], '4h')

    expect(result).toEqual([
      { t: base, end: base + 4 * HOUR, o: 9, h: 12, l: 8, v: 12, n: 6 },
      { t: base + 4 * HOUR, end: base + 8 * HOUR, o: 7, h: 7, l: 7, v: 7, n: 1 }
    ])
  })

  it('adds up the snapshots calculated from GGG hours', () => {
    const base = local('2026-12-18T00:00:00')
    const result = aggregateToInterval([{ t: base, v: 1, n: 3, g: 2 }, { t: base + HOUR, v: 1, g: 1 }, { t: base + 4 * HOUR, v: 1 }], '4h')
    expect(result.map(point => point.g)).toEqual([3, undefined])
  })

  it('averages volumes per bucket', () => {
    const base = local('2026-12-18T00:00:00')
    expect(averageToInterval([
      { t: base, v: 10 },
      { t: base + HOUR, v: 20 },
      { t: base + DAY, v: 5 }
    ], '1d')).toEqual([{ t: base, v: 15 }, { t: base + DAY, v: 5 }])
  })
})

describe('bucket coverage', () => {
  const base = local('2026-12-18T00:00:00')

  it('marks running buckets as forming', () => {
    const coverage = bucketCoverage({ t: base, end: base + DAY, n: 6 }, 60, { now: base + 6 * HOUR })
    expect(coverage).toEqual({ forming: true, partial: false, snapshots: 6, expected: 6 })
  })

  it('marks buckets with too few snapshots as partial', () => {
    expect(bucketCoverage({ t: base, end: base + DAY, n: 10 }, 60, { now: base + 2 * DAY }).partial).toBe(true)
    expect(bucketCoverage({ t: base, end: base + DAY, n: 20 }, 60, { now: base + 2 * DAY }).partial).toBe(false)
  })

  it('only expects snapshots after the requested data start', () => {
    const coverage = bucketCoverage({ t: base, end: base + DAY, n: 4 }, 60, { now: base + 2 * DAY, dataStart: base + 20 * HOUR })
    expect(coverage.expected).toBe(4)
    expect(coverage.partial).toBe(false)
  })

  it('never marks single-snapshot buckets as partial', () => {
    expect(bucketCoverage({ t: base, end: base + HOUR, n: 1 }, 60, { now: base + DAY }).partial).toBe(false)
  })
})

describe('moving average and ticks', () => {
  it('computes a simple moving average once the window is full', () => {
    const points = [1, 2, 3, 4, 5].map((v, i) => ({ t: i, v }))
    expect(movingAverage(points, 3)).toEqual([{ t: 2, v: 2 }, { t: 3, v: 3 }, { t: 4, v: 4 }])
  })

  it('places ticks on local boundaries', () => {
    const ticks = timeTicks(local('2026-12-18T00:30:00'), local('2026-12-19T00:30:00'))
    expect(ticks.length).toBeGreaterThan(1)
    expect(ticks.length).toBeLessThanOrEqual(7)
    for (const tick of ticks) {
      const d = new Date(tick)
      expect(d.getMinutes()).toBe(0)
      expect(d.getHours() % 6).toBe(0)
    }
    const dayTicks = timeTicks(local('2026-11-01T12:00:00'), local('2026-12-18T12:00:00'))
    for (const tick of dayTicks) expect(new Date(tick).getHours()).toBe(0)
  })
})
