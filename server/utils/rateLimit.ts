export interface RateLimitResult {
  ok: boolean
  retryAfterMs: number
}

export interface RateLimiter {
  hit: (key: string, now?: number) => RateLimitResult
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
export function createRateLimiter(options: { max: number, windowMs: number, maxKeys?: number }): RateLimiter {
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
        state = { count: 0, resetAt: now + options.windowMs }
        windows.set(key, state)
      }
      if (state.count >= options.max) return { ok: false, retryAfterMs: state.resetAt - now }
      state.count++
      return { ok: true, retryAfterMs: 0 }
    },
    size: () => windows.size,
    reset: () => windows.clear()
  }
}

export const HISTORY_REQUESTS_PER_MINUTE = 120

/** Per-client limit for `/api/history` (synchronous SQLite reads block the event loop). */
export const historyRateLimiter = createRateLimiter({ max: HISTORY_REQUESTS_PER_MINUTE, windowMs: 60_000 })
