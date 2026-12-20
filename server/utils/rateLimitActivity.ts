import type { RateLimitActivityBucket } from '~~/shared/types/poe'

export type RateLimitActivityKind = 'scheduler' | 'interactive' | 'trade' | 'ggg' | 'rejected' | 'rateLimited'

export const RATE_LIMIT_ACTIVITY_BUCKET_MS = 60_000
export const RATE_LIMIT_ACTIVITY_BUCKETS = 60

const buckets = new Map<number, Record<RateLimitActivityKind, number>>()

function bucketStart(now: number): number {
  return Math.floor(now / RATE_LIMIT_ACTIVITY_BUCKET_MS) * RATE_LIMIT_ACTIVITY_BUCKET_MS
}

function emptyCounts(): Record<RateLimitActivityKind, number> {
  return { scheduler: 0, interactive: 0, trade: 0, ggg: 0, rejected: 0, rateLimited: 0 }
}

/** Counts one provider/trade request outcome in a per-minute ring buffer (last hour, in memory). */
export function recordRateLimitActivity(kind: RateLimitActivityKind, now = Date.now()): void {
  const start = bucketStart(now)
  let counts = buckets.get(start)
  if (!counts) {
    counts = emptyCounts()
    buckets.set(start, counts)
    const oldest = start - (RATE_LIMIT_ACTIVITY_BUCKETS - 1) * RATE_LIMIT_ACTIVITY_BUCKET_MS
    for (const key of buckets.keys()) {
      if (key < oldest) buckets.delete(key)
    }
  }
  counts[kind]++
}

/** The last hour as one entry per minute, oldest first, including empty minutes. */
export function readRateLimitActivity(now = Date.now()): RateLimitActivityBucket[] {
  const current = bucketStart(now)
  const out: RateLimitActivityBucket[] = []
  for (let index = RATE_LIMIT_ACTIVITY_BUCKETS - 1; index >= 0; index--) {
    const t = current - index * RATE_LIMIT_ACTIVITY_BUCKET_MS
    out.push({ t, ...(buckets.get(t) ?? emptyCounts()) })
  }
  return out
}

export function resetRateLimitActivityForTests(): void {
  buckets.clear()
}
