export interface RateLimitActivityBucket {
  t: number
  scheduler: number
  interactive: number
  trade: number
  /** Requests to the GGG Currency Exchange CDN (scheduler only). */
  ggg: number
  rejected: number
  rateLimited: number
}

/** `provider` = exchange price provider (poe.ninja / poe2scout), `gggExchange` = scheduler-only GGG Currency Exchange CDN. */
export type UpstreamHostRole = 'provider' | 'gggExchange'

export type UpstreamHostStatus = 'free' | 'busy' | 'blocked'

export interface UpstreamHostRateLimit {
  host: string
  role: UpstreamHostRole
  status: UpstreamHostStatus
  minIntervalMs: number
  lastRequestAt: number | null
  cooldownUntil: number | null
  lastRateLimitedAt: number | null
  queued: { scheduler: number, interactive: number }
  interactive: {
    used: number
    limit: number
    windowMs: number
    maxWaitMs: number
    nextSlotAt: number | null
  }
  totals: {
    requests: number
    rateLimited: number
    rejected: number
    averageWaitMs: number | null
  }
}

export interface TradeRateLimitRule {
  kind: 'search' | 'fetch'
  maxHits: number
  periodMs: number
  used: number
  fromServer: boolean
}

export interface RateLimitStatusResponse {
  generatedAt: number
  startedAt: number
  upstream: {
    interactiveLimit: number
    interactiveWindowMs: number
    hosts: UpstreamHostRateLimit[]
  }
  trade: {
    enabled: boolean
    cooldownUntil: number | null
    lastRequestAt: number | null
    spacingMs: number
    rules: TradeRateLimitRule[]
    totals: { requests: number, rateLimited: number }
  }
  caches: {
    history: { hits: number, misses: number, entries: number, points: number }
    exchange: { requests: number, upstreamFetches: number }
  }
  activity: {
    bucketMs: number
    buckets: RateLimitActivityBucket[]
  }
}
