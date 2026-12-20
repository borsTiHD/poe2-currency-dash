import type { RateLimitStatusResponse } from '~~/shared/types/poe'
import { readCounterTotal } from '~~/server/utils/metrics'
import { readUpstreamRateLimits } from '~~/server/utils/upstreamFetch'
import { readTradeRateLimits } from '~~/server/utils/tradeApi'
import { readTradeSearchStatus } from '~~/server/utils/tradeSearchLimiter'
import { resolveUpstreamLimits } from '~~/server/utils/limits'
import { resolveTradeEnabled, resolveTradeSearchEnabled } from '~~/server/utils/tradeConfig'
import { historyCacheSize } from '~~/server/utils/historyCache'
import { RATE_LIMIT_ACTIVITY_BUCKET_MS, readRateLimitActivity } from '~~/server/utils/rateLimitActivity'

const processStartedAt = Date.now() - Math.round(process.uptime() * 1000)

/** In-memory rate limit state of this server process (no client addresses, nothing from the database). */
export function readRateLimitStatus(now = Date.now()): RateLimitStatusResponse {
  const upstreamLimits = resolveUpstreamLimits()
  const trade = readTradeRateLimits(now)
  return {
    generatedAt: now,
    startedAt: processStartedAt,
    upstream: {
      interactiveLimit: upstreamLimits.interactiveRequestLimit,
      interactiveWindowMs: upstreamLimits.interactiveWindowMs,
      hosts: readUpstreamRateLimits(now).sort((a, b) => a.host.localeCompare(b.host))
    },
    trade: {
      enabled: resolveTradeEnabled(),
      ...trade,
      search: { enabled: resolveTradeSearchEnabled(), ...readTradeSearchStatus(now) }
    },
    caches: {
      history: {
        hits: readCounterTotal('poe2_dash_history_cache_total', { result: 'hit' }),
        misses: readCounterTotal('poe2_dash_history_cache_total', { result: 'miss' }),
        ...historyCacheSize()
      },
      exchange: {
        requests: readCounterTotal('poe2_dash_exchange_requests_total'),
        upstreamFetches: readCounterTotal('poe2_dash_exchange_upstream_fetches_total')
      }
    },
    activity: {
      bucketMs: RATE_LIMIT_ACTIVITY_BUCKET_MS,
      buckets: readRateLimitActivity(now)
    }
  }
}
