import { createRateLimiter } from '~~/server/utils/rateLimit'
import { resolveTradeSearchLimits } from '~~/server/utils/limits'

const TRADE_SEARCH_GLOBAL_WINDOW_MS = 60_000
const BUSY_RETRY_MS = 5_000

const clientLimiter = createRateLimiter({ max: 1, windowMs: () => resolveTradeSearchLimits().cooldownMs, maxKeys: 5_000 })
const globalLimiter = createRateLimiter({ max: () => resolveTradeSearchLimits().maxPerMinute, windowMs: TRADE_SEARCH_GLOBAL_WINDOW_MS, maxKeys: 1 })
let running = 0

export type TradeSearchSlot
  = | { ok: true, release: () => void }
    | { ok: false, reason: 'cooldown' | 'busy', retryAfterMs: number }

/**
 * Admission control for uncached free trade searches: a per-client cooldown
 * plus a server-wide concurrency and per-minute cap, so many clients (or
 * rotating addresses) cannot drain the shared GGG budget that the tracked
 * items scheduler also depends on.
 */
export function acquireTradeSearchSlot(clientKey: string, now = Date.now()): TradeSearchSlot {
  const limits = resolveTradeSearchLimits()
  if (limits.cooldownMs > 0) {
    const client = clientLimiter.hit(clientKey, now)
    if (!client.ok) return { ok: false, reason: 'cooldown', retryAfterMs: client.retryAfterMs }
  }
  if (running >= limits.maxConcurrent) return { ok: false, reason: 'busy', retryAfterMs: BUSY_RETRY_MS }
  const global = globalLimiter.hit('global', now)
  if (!global.ok) return { ok: false, reason: 'busy', retryAfterMs: global.retryAfterMs }
  running++
  let released = false
  return {
    ok: true,
    release: () => {
      if (released) return
      released = true
      running = Math.max(0, running - 1)
    }
  }
}

export function resetTradeSearchLimiterForTests() {
  clientLimiter.reset()
  globalLimiter.reset()
  running = 0
}
