import { describe, expect, it } from 'vitest'
import { nextIntervalStart } from '~~/server/utils/schedulerSchedule'

describe('nextIntervalStart', () => {
  it('returns the next aligned interval boundary', () => {
    const hour = 60 * 60 * 1000
    const base = new Date('2026-12-17T17:00:00Z').getTime()
    expect(nextIntervalStart(base, 60)).toBe(base + hour)
    expect(nextIntervalStart(base + 25 * 60 * 1000, 60)).toBe(base + hour)
    expect(nextIntervalStart(base + 25 * 60 * 1000, 30)).toBe(base + 30 * 60 * 1000)
  })
})
