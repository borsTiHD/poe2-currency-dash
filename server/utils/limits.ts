import { serverLog } from '~~/server/utils/serverLog'

interface NumberSetting {
  fallback: number
  min: number
  max?: number
}

const warned = new Set<string>()

function readNumber(group: string, key: string, setting: NumberSetting): number {
  const config = useRuntimeConfig() as Record<string, unknown>
  const section = config[group]
  const raw = section && typeof section === 'object' ? (section as Record<string, unknown>)[key] : undefined
  if (raw === undefined || raw === null || raw === '') return setting.fallback
  const parsed = Number(raw)
  if (!Number.isFinite(parsed) || parsed < setting.min) {
    const id = `${group}.${key}`
    if (!warned.has(id)) {
      warned.add(id)
      serverLog.warn(`[config] invalid value "${String(raw)}" for ${group}.${key} (min ${setting.min}), using ${setting.fallback}`)
    }
    return setting.fallback
  }
  return Math.min(setting.max ?? Number.POSITIVE_INFINITY, parsed)
}

function readInt(group: string, key: string, setting: NumberSetting): number {
  return Math.floor(readNumber(group, key, setting))
}

export const LIMIT_DEFAULTS = {
  upstream: {
    minIntervalMs: 5000,
    timeoutMs: 15_000,
    maxRetries: 3,
    interactiveRequestLimit: 8,
    interactiveWindowMinutes: 5,
    interactiveMaxWaitSeconds: 30
  },
  cache: {
    exchangeMinutes: 10,
    leaguesMinutes: 360
  },
  history: {
    rateLimitPerMinute: 120
  },
  trade: {
    requestSpacingMs: 750,
    requestTimeoutMs: 15_000,
    searchCooldownSeconds: 10,
    searchMaxConcurrent: 2,
    searchMaxPerMinute: 5,
    searchCacheMinutes: 10,
    searchEmptyCacheMinutes: 2,
    searchCacheMaxEntries: 500,
    maxTrackedItems: 30
  },
  alerts: {
    maxRules: 100,
    notifyTimeoutMs: 10_000
  },
  gggExchange: {
    maxHoursPerRun: 24,
    requestTimeoutMs: 60_000,
    availabilityDelayMinutes: 5
  },
  oidc: {
    sessionHours: 8
  },
  admin: {
    sessionHours: 24 * 7
  },
  scheduler: {
    retryMaxAttempts: 4,
    retryBaseDelaySeconds: 15,
    retryRateLimitDelaySeconds: 60,
    retryMaxDelaySeconds: 300,
    retryPollSeconds: 15
  }
} as const

export interface UpstreamLimits {
  minIntervalMs: number
  timeoutMs: number
  maxRetries: number
  interactiveRequestLimit: number
  interactiveWindowMs: number
  interactiveMaxWaitMs: number
}

/** Exchange provider requests (poe.ninja / poe2scout), see server/utils/upstreamFetch.ts. */
export function resolveUpstreamLimits(): UpstreamLimits {
  const d = LIMIT_DEFAULTS.upstream
  return {
    minIntervalMs: readInt('upstream', 'minIntervalMs', { fallback: d.minIntervalMs, min: 0 }),
    timeoutMs: readInt('upstream', 'timeoutMs', { fallback: d.timeoutMs, min: 1000 }),
    maxRetries: readInt('upstream', 'maxRetries', { fallback: d.maxRetries, min: 0, max: 10 }),
    interactiveRequestLimit: readInt('upstream', 'interactiveRequestLimit', { fallback: d.interactiveRequestLimit, min: 0 }),
    interactiveWindowMs: readNumber('upstream', 'interactiveWindowMinutes', { fallback: d.interactiveWindowMinutes, min: 0.1 }) * 60_000,
    interactiveMaxWaitMs: readNumber('upstream', 'interactiveMaxWaitSeconds', { fallback: d.interactiveMaxWaitSeconds, min: 0 }) * 1000
  }
}

/** Server response cache lifetimes in seconds (Nitro `maxAge`, stale values keep being served while revalidating). */
export function resolveCacheLimits(): { exchangeSeconds: number, leaguesSeconds: number } {
  const d = LIMIT_DEFAULTS.cache
  return {
    exchangeSeconds: Math.round(readNumber('cache', 'exchangeMinutes', { fallback: d.exchangeMinutes, min: 1 }) * 60),
    leaguesSeconds: Math.round(readNumber('cache', 'leaguesMinutes', { fallback: d.leaguesMinutes, min: 1 }) * 60)
  }
}

/** Per-client requests per minute for `/api/history`. */
export function resolveHistoryRateLimit(): number {
  return readInt('history', 'rateLimitPerMinute', { fallback: LIMIT_DEFAULTS.history.rateLimitPerMinute, min: 1 })
}

/** GGG Trade API client (shared by the tracked items task and the free search). */
export function resolveTradeApiLimits(): { requestSpacingMs: number, requestTimeoutMs: number } {
  const d = LIMIT_DEFAULTS.trade
  return {
    requestSpacingMs: readInt('trade', 'requestSpacingMs', { fallback: d.requestSpacingMs, min: 0 }),
    requestTimeoutMs: readInt('trade', 'requestTimeoutMs', { fallback: d.requestTimeoutMs, min: 1000 })
  }
}

/** Active tracked items allowed in the admin area; a longer list written by hand keeps working. */
export function resolveMaxTrackedItems(): number {
  return readInt('trade', 'maxTrackedItems', { fallback: LIMIT_DEFAULTS.trade.maxTrackedItems, min: 1 })
}

export interface TradeSearchLimits {
  cooldownMs: number
  maxConcurrent: number
  maxPerMinute: number
  cacheMs: number
  emptyCacheMs: number
  cacheMaxEntries: number
}

/** Admission control and cache of the free `/api/trade/search`. */
export function resolveTradeSearchLimits(): TradeSearchLimits {
  const d = LIMIT_DEFAULTS.trade
  return {
    cooldownMs: readNumber('trade', 'searchCooldownSeconds', { fallback: d.searchCooldownSeconds, min: 0 }) * 1000,
    maxConcurrent: readInt('trade', 'searchMaxConcurrent', { fallback: d.searchMaxConcurrent, min: 1 }),
    maxPerMinute: readInt('trade', 'searchMaxPerMinute', { fallback: d.searchMaxPerMinute, min: 1 }),
    cacheMs: readNumber('trade', 'searchCacheMinutes', { fallback: d.searchCacheMinutes, min: 0 }) * 60_000,
    emptyCacheMs: readNumber('trade', 'searchEmptyCacheMinutes', { fallback: d.searchEmptyCacheMinutes, min: 0 }) * 60_000,
    cacheMaxEntries: readInt('trade', 'searchCacheMaxEntries', { fallback: d.searchCacheMaxEntries, min: 1 })
  }
}

export interface SchedulerRetryLimits {
  maxAttempts: number
  baseDelayMs: number
  rateLimitDelayMs: number
  maxDelayMs: number
  pollMs: number
}

/** Bounded retry queue of both schedulers (exchange snapshots and tracked trade items). */
export function resolveSchedulerRetryLimits(): SchedulerRetryLimits {
  const d = LIMIT_DEFAULTS.scheduler
  return {
    maxAttempts: readInt('scheduler', 'retryMaxAttempts', { fallback: d.retryMaxAttempts, min: 1 }),
    baseDelayMs: readNumber('scheduler', 'retryBaseDelaySeconds', { fallback: d.retryBaseDelaySeconds, min: 1 }) * 1000,
    rateLimitDelayMs: readNumber('scheduler', 'retryRateLimitDelaySeconds', { fallback: d.retryRateLimitDelaySeconds, min: 1 }) * 1000,
    maxDelayMs: readNumber('scheduler', 'retryMaxDelaySeconds', { fallback: d.retryMaxDelaySeconds, min: 1 }) * 1000,
    pollMs: readNumber('scheduler', 'retryPollSeconds', { fallback: d.retryPollSeconds, min: 5 }) * 1000
  }
}

/** Price alerts: rule cap of alerts.json and the webhook request timeout. */
export function resolveAlertLimits(): { maxRules: number, notifyTimeoutMs: number } {
  const d = LIMIT_DEFAULTS.alerts
  return {
    maxRules: readInt('alerts', 'maxRules', { fallback: d.maxRules, min: 1 }),
    notifyTimeoutMs: readInt('alerts', 'notifyTimeoutMs', { fallback: d.notifyTimeoutMs, min: 1000 })
  }
}

export interface GggExchangeLimits {
  maxHoursPerRun: number
  requestTimeoutMs: number
  availabilityDelayMs: number
}

/** GGG Currency Exchange task: hours per run (backfill chunk), request timeout and the wait after the full hour. */
export function resolveGggExchangeLimits(): GggExchangeLimits {
  const d = LIMIT_DEFAULTS.gggExchange
  return {
    maxHoursPerRun: readInt('gggExchange', 'maxHoursPerRun', { fallback: d.maxHoursPerRun, min: 1, max: 500 }),
    requestTimeoutMs: readInt('gggExchange', 'requestTimeoutMs', { fallback: d.requestTimeoutMs, min: 1000 }),
    availabilityDelayMs: readNumber('gggExchange', 'availabilityDelayMinutes', { fallback: d.availabilityDelayMinutes, min: 0, max: 59 }) * 60_000
  }
}

/** Lifetime of a session after the password login; it is not extended by activity. */
export function resolveAdminSessionSeconds(): number {
  return Math.round(readNumber('admin', 'sessionHours', { fallback: LIMIT_DEFAULTS.admin.sessionHours, min: 0.25, max: 24 * 30 }) * 3600)
}

/** Lifetime of a session after the OIDC login; it is not extended by activity. */
export function resolveOidcSessionSeconds(): number {
  return Math.round(readNumber('oidc', 'sessionHours', { fallback: LIMIT_DEFAULTS.oidc.sessionHours, min: 0.25, max: 24 * 30 }) * 3600)
}
