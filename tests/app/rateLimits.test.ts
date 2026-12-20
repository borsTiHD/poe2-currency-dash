import { describe, expect, it } from 'vitest'
import { formatPeriod, hitRate, hostStatusColor, remainingMs, summarizeActivity, usageColor } from '~/utils/rateLimits'

describe('rate limit display helpers', () => {
  it('counts down from the server time, corrected for the time since the response', () => {
    expect(remainingMs(10_000, 4_000, 100_000, 101_000)).toBe(5_000)
    expect(remainingMs(10_000, 4_000, 100_000, 120_000)).toBe(0)
    expect(remainingMs(null, 4_000, 100_000, 100_000)).toBe(0)
  })

  it('formats periods', () => {
    expect(formatPeriod(10_000)).toBe('10 s')
    expect(formatPeriod(300_000)).toBe('5 min')
    expect(formatPeriod(7_200_000)).toBe('2 h')
  })

  it('rates usage, host status and cache hit rate', () => {
    expect(usageColor(2, 8)).toBe('success')
    expect(usageColor(6, 8)).toBe('warning')
    expect(usageColor(8, 8)).toBe('error')
    expect(usageColor(0, 0)).toBe('error')
    expect(hostStatusColor('blocked')).toBe('error')
    expect(hostStatusColor('busy')).toBe('warning')
    expect(hitRate(3, 4)).toBe(75)
    expect(hitRate(0, 0)).toBeNull()
  })

  it('sums the activity buckets and finds the busiest minute', () => {
    const totals = summarizeActivity([
      { t: 0, scheduler: 2, interactive: 1, trade: 0, ggg: 0, rejected: 1, rateLimited: 0 },
      { t: 60_000, scheduler: 1, interactive: 0, trade: 4, ggg: 2, rejected: 0, rateLimited: 2 }
    ])
    expect(totals).toEqual({ scheduler: 3, interactive: 1, trade: 4, ggg: 2, rejected: 1, rateLimited: 2, peak: 7 })
  })
})
