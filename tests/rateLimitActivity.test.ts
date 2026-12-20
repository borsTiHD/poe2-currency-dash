import { describe, expect, it } from 'vitest'
import {
  RATE_LIMIT_ACTIVITY_BUCKETS,
  RATE_LIMIT_ACTIVITY_BUCKET_MS,
  readRateLimitActivity,
  recordRateLimitActivity,
  resetRateLimitActivityForTests
} from '~~/server/utils/rateLimitActivity'

describe('rate limit activity buffer', () => {
  it('keeps one bucket per minute for the last hour, including empty minutes', () => {
    resetRateLimitActivityForTests()
    const start = 1_800_000_000_000
    recordRateLimitActivity('scheduler', start)
    recordRateLimitActivity('scheduler', start + 10_000)
    recordRateLimitActivity('trade', start + 5 * RATE_LIMIT_ACTIVITY_BUCKET_MS)
    recordRateLimitActivity('rejected', start + 5 * RATE_LIMIT_ACTIVITY_BUCKET_MS)

    const buckets = readRateLimitActivity(start + 5 * RATE_LIMIT_ACTIVITY_BUCKET_MS)
    expect(buckets).toHaveLength(RATE_LIMIT_ACTIVITY_BUCKETS)
    expect(buckets.at(-1)).toMatchObject({ trade: 1, rejected: 1, scheduler: 0 })
    expect(buckets.at(-6)).toMatchObject({ scheduler: 2 })
    expect(buckets.at(-2)).toMatchObject({ scheduler: 0, interactive: 0, trade: 0 })
  })

  it('drops minutes older than one hour', () => {
    resetRateLimitActivityForTests()
    const start = 1_800_000_000_000
    recordRateLimitActivity('interactive', start)
    const later = start + RATE_LIMIT_ACTIVITY_BUCKETS * RATE_LIMIT_ACTIVITY_BUCKET_MS
    recordRateLimitActivity('interactive', later)
    const buckets = readRateLimitActivity(later)
    expect(buckets.reduce((sum, bucket) => sum + bucket.interactive, 0)).toBe(1)
  })
})
