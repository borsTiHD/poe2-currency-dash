import { describe, expect, it } from 'vitest'
import { isTimestampInCurrentInterval } from '~~/server/utils/schedulerStartup'

describe('scheduler startup interval check', () => {
  const HOUR_MS = 60 * 60 * 1000
  const now = new Date('2026-12-17T17:25:00Z').getTime()
  const currentBucket = Math.floor(now / HOUR_MS) * HOUR_MS

  it('treats missing timestamps as stale', () => {
    expect(isTimestampInCurrentInterval(undefined, now, 60)).toBe(false)
  })

  it('accepts timestamps inside the current interval bucket', () => {
    expect(isTimestampInCurrentInterval(currentBucket, now, 60)).toBe(true)
    expect(isTimestampInCurrentInterval(currentBucket + 20 * 60 * 1000, now, 60)).toBe(true)
  })

  it('rejects timestamps from earlier intervals', () => {
    expect(isTimestampInCurrentInterval(currentBucket - 1, now, 60)).toBe(false)
    expect(isTimestampInCurrentInterval(currentBucket - HOUR_MS, now, 60)).toBe(false)
  })
})
