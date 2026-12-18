import { describe, expect, it } from 'vitest'
import { formatCountdown, nextOccurrence } from '~/utils/countdown'

const MINUTE = 60_000

describe('nextOccurrence', () => {
  it('keeps a future run time', () => {
    expect(nextOccurrence(10 * MINUTE, 60 * MINUTE, 5 * MINUTE)).toBe(10 * MINUTE)
  })

  it('rolls over to the next interval once the run time has passed', () => {
    expect(nextOccurrence(10 * MINUTE, 60 * MINUTE, 10 * MINUTE)).toBe(70 * MINUTE)
    expect(nextOccurrence(10 * MINUTE, 60 * MINUTE, 135 * MINUTE)).toBe(190 * MINUTE)
  })

  it('does not roll over without a valid interval', () => {
    expect(nextOccurrence(10 * MINUTE, 0, 20 * MINUTE)).toBe(10 * MINUTE)
  })
})

describe('formatCountdown', () => {
  it('formats minutes, hours and days', () => {
    expect(formatCountdown(0)).toBe('0:00')
    expect(formatCountdown(-5000)).toBe('0:00')
    expect(formatCountdown(4_200)).toBe('0:05')
    expect(formatCountdown(12 * MINUTE + 34_000)).toBe('12:34')
    expect(formatCountdown(2 * 60 * MINUTE + 3 * MINUTE + 4_000)).toBe('2:03:04')
    expect(formatCountdown(26 * 60 * MINUTE + 5_000)).toBe('1d 2:00:05')
  })
})
