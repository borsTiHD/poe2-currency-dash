import { resolveHistoryRateLimit } from '~~/server/utils/limits'

export interface RateLimitResult {
  ok: boolean
  retryAfterMs: number
}

export interface RateLimiter {
  hit: (key: string, now?: number) => RateLimitResult
  /** Counts an accepted request as several, for work that turns out to be expensive. */
  charge: (key: string, amount: number) => void
  size: () => number
  reset: () => void
}

interface WindowState {
  count: number
  resetAt: number
}

/**
 * Fixed-window limiter per key (e.g. client IP), bounded to `maxKeys`
 * entries so rotating keys cannot grow memory without limit.
 */
export function createRateLimiter(options: { max: number | (() => number), windowMs: number | (() => number), maxKeys?: number }): RateLimiter {
  const max = () => typeof options.max === 'function' ? options.max() : options.max
  const windowMs = () => typeof options.windowMs === 'function' ? options.windowMs() : options.windowMs
  const maxKeys = options.maxKeys ?? 10_000
  const windows = new Map<string, WindowState>()

  function prune(now: number) {
    for (const [key, state] of windows) {
      if (state.resetAt <= now) windows.delete(key)
    }
    while (windows.size >= maxKeys) {
      const oldest = windows.keys().next().value
      if (oldest === undefined) break
      windows.delete(oldest)
    }
  }

  return {
    hit(key, now = Date.now()) {
      let state = windows.get(key)
      if (!state || state.resetAt <= now) {
        if (state) windows.delete(key)
        if (windows.size >= maxKeys) prune(now)
        state = { count: 0, resetAt: now + windowMs() }
        windows.set(key, state)
      }
      if (state.count >= max()) return { ok: false, retryAfterMs: state.resetAt - now }
      state.count++
      return { ok: true, retryAfterMs: 0 }
    },
    charge(key, amount) {
      const state = windows.get(key)
      if (state) state.count += amount
    },
    size: () => windows.size,
    reset: () => windows.clear()
  }
}

/** Per-client limit for `/api/history` (synchronous SQLite reads block the event loop) and the other stored data, POE2_HISTORY_RATE_LIMIT_PER_MINUTE. */
export const historyRateLimiter = createRateLimiter({ max: () => resolveHistoryRateLimit(), windowMs: 60_000 })
