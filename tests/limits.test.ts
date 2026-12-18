import { beforeEach, describe, expect, it } from 'vitest'
import { installNitroGlobals } from './helpers/nitro'

const runtime: Partial<Record<'upstream' | 'cache' | 'history' | 'trade' | 'scheduler', Record<string, unknown>>> = {}
installNitroGlobals(runtime)

const {
  resolveCacheLimits,
  resolveHistoryRateLimit,
  resolveSchedulerRetryLimits,
  resolveTradeApiLimits,
  resolveTradeSearchLimits,
  resolveUpstreamLimits
} = await import('~~/server/utils/limits')
const { createRateLimiter } = await import('~~/server/utils/rateLimit')
const { computeRetryDelayMs } = await import('~~/server/utils/schedulerRetryQueue')
const { acquireTradeSearchSlot, resetTradeSearchLimiterForTests } = await import('~~/server/utils/tradeSearchLimiter')

beforeEach(() => {
  runtime.upstream = undefined
  runtime.cache = undefined
  runtime.history = undefined
  runtime.trade = undefined
  runtime.scheduler = undefined
  resetTradeSearchLimiterForTests()
})

describe('limits config', () => {
  it('uses the current defaults when nothing is configured', () => {
    expect(resolveUpstreamLimits()).toEqual({
      minIntervalMs: 5000,
      timeoutMs: 15_000,
      maxRetries: 3,
      interactiveRequestLimit: 8,
      interactiveWindowMs: 300_000,
      interactiveMaxWaitMs: 30_000
    })
    expect(resolveCacheLimits()).toEqual({ exchangeSeconds: 600, leaguesSeconds: 21_600 })
    expect(resolveHistoryRateLimit()).toBe(120)
    expect(resolveTradeApiLimits()).toEqual({ requestSpacingMs: 750, requestTimeoutMs: 15_000 })
    expect(resolveTradeSearchLimits()).toEqual({
      cooldownMs: 10_000,
      maxConcurrent: 2,
      maxPerMinute: 5,
      cacheMs: 600_000,
      emptyCacheMs: 120_000,
      cacheMaxEntries: 500
    })
    expect(resolveSchedulerRetryLimits()).toEqual({
      maxAttempts: 4,
      baseDelayMs: 15_000,
      rateLimitDelayMs: 60_000,
      maxDelayMs: 300_000,
      pollMs: 15_000
    })
  })

  it('reads env-style string values and converts units', () => {
    runtime.upstream = { minIntervalMs: '10000', interactiveRequestLimit: '0', interactiveWindowMinutes: '10', interactiveMaxWaitSeconds: '5' }
    runtime.cache = { exchangeMinutes: '15', leaguesMinutes: '60' }
    runtime.history = { rateLimitPerMinute: '30' }
    runtime.trade = { searchCooldownSeconds: '0', searchMaxPerMinute: '3', searchCacheMinutes: '30' }
    runtime.scheduler = { retryMaxAttempts: '2', retryBaseDelaySeconds: '30' }

    expect(resolveUpstreamLimits()).toMatchObject({ minIntervalMs: 10_000, interactiveRequestLimit: 0, interactiveWindowMs: 600_000, interactiveMaxWaitMs: 5000 })
    expect(resolveCacheLimits()).toEqual({ exchangeSeconds: 900, leaguesSeconds: 3600 })
    expect(resolveHistoryRateLimit()).toBe(30)
    expect(resolveTradeSearchLimits()).toMatchObject({ cooldownMs: 0, maxPerMinute: 3, cacheMs: 1_800_000 })
    expect(resolveSchedulerRetryLimits()).toMatchObject({ maxAttempts: 2, baseDelayMs: 30_000 })
  })

  it('falls back to defaults for invalid or too small values and caps retries', () => {
    runtime.upstream = { timeoutMs: '50', maxRetries: '99', minIntervalMs: 'abc' }
    runtime.history = { rateLimitPerMinute: '0' }
    runtime.scheduler = { retryPollSeconds: '1' }

    expect(resolveUpstreamLimits()).toMatchObject({ timeoutMs: 15_000, maxRetries: 10, minIntervalMs: 5000 })
    expect(resolveHistoryRateLimit()).toBe(120)
    expect(resolveSchedulerRetryLimits().pollMs).toBe(15_000)
  })
})

describe('limits applied', () => {
  it('rate limiters read max and window lazily', () => {
    let max = 1
    const limiter = createRateLimiter({ max: () => max, windowMs: () => 1000 })
    expect(limiter.hit('a', 0).ok).toBe(true)
    expect(limiter.hit('a', 1)).toEqual({ ok: false, retryAfterMs: 999 })
    max = 2
    expect(limiter.hit('a', 2).ok).toBe(true)
  })

  it('uses configured trade search cooldown, concurrency and per-minute cap', () => {
    runtime.trade = { searchCooldownSeconds: '0', searchMaxConcurrent: '1', searchMaxPerMinute: '2' }
    const first = acquireTradeSearchSlot('client', 0)
    expect(first.ok).toBe(true)
    expect(acquireTradeSearchSlot('client', 1)).toMatchObject({ ok: false, reason: 'busy' })
    if (first.ok) first.release()
    expect(acquireTradeSearchSlot('client', 2).ok).toBe(true)
    expect(acquireTradeSearchSlot('other', 3)).toMatchObject({ ok: false, reason: 'busy' })
  })

  it('uses configured scheduler retry delays', () => {
    runtime.scheduler = { retryBaseDelaySeconds: '10', retryRateLimitDelaySeconds: '120', retryMaxDelaySeconds: '200' }
    expect(computeRetryDelayMs(1, new Error('x'))).toBe(10_000)
    expect(computeRetryDelayMs(2, new Error('x'))).toBe(20_000)
    expect(computeRetryDelayMs(1, { statusCode: 429 })).toBe(120_000)
    expect(computeRetryDelayMs(6, new Error('x'))).toBe(200_000)
  })
})
