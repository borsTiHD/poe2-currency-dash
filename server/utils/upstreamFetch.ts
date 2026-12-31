import { AsyncLocalStorage } from 'node:async_hooks'
import { serverLog } from '~~/server/utils/serverLog'
import { resolveUpstreamLimits } from '~~/server/utils/limits'
import { incCounter, readCounterTotal } from '~~/server/utils/metrics'
import { recordRateLimitActivity } from '~~/server/utils/rateLimitActivity'
import type { UpstreamHostRateLimit, UpstreamHostRole } from '~~/shared/types/poe'

export type UpstreamPriority = 'scheduler' | 'interactive'

interface UpstreamOptions {
  minIntervalMs?: number
  userAgent?: string
  timeoutMs?: number
  maxRetries?: number
  priority?: UpstreamPriority
  /** `gggExchange` marks the scheduler-only GGG Currency Exchange CDN (own activity series, no visitor budget). */
  role?: UpstreamHostRole
}

interface Waiter {
  priority: UpstreamPriority
  minIntervalMs: number
  deadline: number | null
  resolve: () => void
  reject: (err: unknown) => void
}

interface HostState {
  lastRequestAt: number
  blockedUntil: number
  lastRateLimitedAt: number
  waiters: Waiter[]
  interactiveHits: number[]
  timer: ReturnType<typeof setTimeout> | null
  role: UpstreamHostRole
}

const hosts = new Map<string, HostState>()
const priorityContext = new AsyncLocalStorage<{ priority: UpstreamPriority, maxWaitMs?: number }>()

export interface UpstreamHostState {
  host: string
  queued: number
  cooldownRemainingMs: number
}

/** Current per-host queue/cooldown state (for /metrics). */
export function readUpstreamHostStates(now = Date.now()): UpstreamHostState[] {
  return Array.from(hosts.entries()).map(([host, state]) => ({
    host,
    queued: state.waiters.length,
    cooldownRemainingMs: Math.max(0, state.blockedUntil - now)
  }))
}

/** Detailed per-host limiter state for the server info page (read-only, does not touch the queue). */
export function readUpstreamRateLimits(now = Date.now()): UpstreamHostRateLimit[] {
  const limits = resolveUpstreamLimits()
  return Array.from(hosts.entries()).map(([host, state]) => {
    const hits = state.interactiveHits.filter(t => t > now - limits.interactiveWindowMs)
    const used = hits.length
    const limit = limits.interactiveRequestLimit
    const nextSlotAt = limit > 0 && used >= limit ? hits[used - limit]! + limits.interactiveWindowMs : null
    const cooldownUntil = state.blockedUntil > now ? state.blockedUntil : null
    const waitCount = readCounterTotal('poe2_dash_upstream_wait_seconds_count', { host })
    const visitorBudgetFull = state.role === 'provider' && (limit === 0 || used >= limit)
    return {
      host,
      role: state.role,
      status: cooldownUntil !== null ? 'blocked' : visitorBudgetFull ? 'busy' : 'free',
      minIntervalMs: limits.minIntervalMs,
      lastRequestAt: state.lastRequestAt || null,
      cooldownUntil,
      lastRateLimitedAt: state.lastRateLimitedAt || null,
      queued: {
        scheduler: state.waiters.filter(w => w.priority === 'scheduler').length,
        interactive: state.waiters.filter(w => w.priority === 'interactive').length
      },
      interactive: { used, limit, windowMs: limits.interactiveWindowMs, maxWaitMs: limits.interactiveMaxWaitMs, nextSlotAt },
      totals: {
        requests: readCounterTotal('poe2_dash_upstream_requests_total', { host }),
        rateLimited: readCounterTotal('poe2_dash_upstream_rate_limited_total', { host }),
        rejected: readCounterTotal('poe2_dash_upstream_rejected_total', { host }),
        averageWaitMs: waitCount > 0 ? Math.round(readCounterTotal('poe2_dash_upstream_wait_seconds_sum', { host }) / waitCount * 1000) : null
      }
    }
  })
}

/**
 * Runs `fn` so that all upstream requests made inside it use the given priority. Scheduler requests wait
 * for a slot as long as it takes; `maxWaitMs` limits that when a visitor waits for the answer.
 */
export function runWithUpstreamPriority<T>(priority: UpstreamPriority, fn: () => T, options: { maxWaitMs?: number } = {}): T {
  return priorityContext.run({ priority, ...options }, fn)
}

export function currentUpstreamPriority(): UpstreamPriority {
  return priorityContext.getStore()?.priority ?? 'interactive'
}

function hostState(host: string): HostState {
  let state = hosts.get(host)
  if (!state) {
    state = { lastRequestAt: 0, blockedUntil: 0, lastRateLimitedAt: 0, waiters: [], interactiveHits: [], timer: null, role: 'provider' }
    hosts.set(host, state)
  }
  return state
}

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

function statusClass(status: number): string {
  if (status === 429) return '429'
  return `${Math.floor(status / 100)}xx`
}

function capacityError(host: string, retryAfterMs: number) {
  return createError({
    statusCode: 503,
    statusMessage: `Upstream capacity for ${host} is busy. Please try again shortly.`,
    data: { retryAfterMs: Math.max(1000, Math.ceil(retryAfterMs)) }
  })
}

interface InteractiveBudget {
  limit: number
  windowMs: number
}

function interactiveBudgetReadyAt(state: HostState, budget: InteractiveBudget, now: number): number {
  state.interactiveHits = state.interactiveHits.filter(t => t > now - budget.windowMs)
  if (state.interactiveHits.length < budget.limit) return now
  return state.interactiveHits[state.interactiveHits.length - budget.limit]! + budget.windowMs
}

function readyAt(state: HostState, waiter: Waiter, budget: InteractiveBudget, now: number): number {
  const spacing = Math.max(state.lastRequestAt + waiter.minIntervalMs, state.blockedUntil, now)
  if (waiter.priority === 'scheduler') return spacing
  return Math.max(spacing, interactiveBudgetReadyAt(state, budget, now))
}

function nextWaiter(state: HostState): Waiter | undefined {
  return state.waiters.find(w => w.priority === 'scheduler') ?? state.waiters[0]
}

function removeWaiter(state: HostState, waiter: Waiter) {
  const index = state.waiters.indexOf(waiter)
  if (index >= 0) state.waiters.splice(index, 1)
}

function pump(host: string) {
  const state = hostState(host)
  if (state.timer) {
    clearTimeout(state.timer)
    state.timer = null
  }
  const limits = resolveUpstreamLimits()
  const budget: InteractiveBudget = { limit: limits.interactiveRequestLimit, windowMs: limits.interactiveWindowMs }
  for (;;) {
    const now = Date.now()
    for (const waiter of [...state.waiters]) {
      if (waiter.deadline !== null && waiter.deadline < readyAt(state, waiter, budget, now)) {
        removeWaiter(state, waiter)
        serverLog.warn(`[upstream] dropping ${waiter.priority} request for ${host}: no free slot within its wait limit`)
        incCounter('poe2_dash_upstream_rejected_total', { host })
        recordRateLimitActivity('rejected')
        waiter.reject(capacityError(host, readyAt(state, waiter, budget, now) - now))
      }
    }
    const waiter = nextWaiter(state)
    if (!waiter) return
    const at = readyAt(state, waiter, budget, now)
    if (at > now) {
      serverLog.debug(`[upstream] waiting ${Math.ceil(at - now)}ms for ${host} ${waiter.priority} slot`)
      state.timer = setTimeout(() => pump(host), at - now)
      return
    }
    removeWaiter(state, waiter)
    state.lastRequestAt = now
    if (waiter.priority === 'interactive') state.interactiveHits.push(now)
    waiter.resolve()
  }
}

function waitForSlot(host: string, minIntervalMs: number, priority: UpstreamPriority, deadline: number | null): Promise<void> {
  const state = hostState(host)
  if (priority === 'interactive') {
    const limits = resolveUpstreamLimits()
    if (limits.interactiveRequestLimit === 0) {
      incCounter('poe2_dash_upstream_rejected_total', { host })
      recordRateLimitActivity('rejected')
      return Promise.reject(capacityError(host, limits.interactiveWindowMs))
    }
  }
  return new Promise<void>((resolve, reject) => {
    state.waiters.push({ priority, minIntervalMs, deadline, resolve, reject })
    pump(host)
  })
}

/**
 * Rate-limited upstream JSON fetch with a per-host priority queue.
 * Enforces minimum spacing between requests to the same host. Scheduler
 * requests (see runWithUpstreamPriority) always get the next free slot;
 * user-triggered requests are limited to a share per budget window and a maximum
 * queue time, so scheduled snapshots keep a reserved budget. HTTP 429 puts
 * the whole host into a cooldown (Retry-After when present). An empty body
 * resolves to null so callers can normalize "unknown league" responses.
 */
export async function fetchUpstreamJson<T>(url: string, opts: UpstreamOptions = {}): Promise<T | null> {
  const limits = resolveUpstreamLimits()
  const minIntervalMs = opts.minIntervalMs ?? limits.minIntervalMs
  const maxRetries = opts.maxRetries ?? limits.maxRetries
  const priority = opts.priority ?? currentUpstreamPriority()
  const host = hostOf(url)
  if (opts.role) hostState(host).role = opts.role
  const activity = opts.role === 'gggExchange' ? 'ggg' : priority
  const maxWaitMs = priority === 'interactive' ? limits.interactiveMaxWaitMs : priorityContext.getStore()?.maxWaitMs
  const deadline = maxWaitMs === undefined ? null : Date.now() + maxWaitMs

  for (let attempt = 0; ; attempt++) {
    const waitStartedAt = Date.now()
    await waitForSlot(host, minIntervalMs, priority, deadline)
    const startedAt = Date.now()
    incCounter('poe2_dash_upstream_wait_seconds_sum', { host, priority }, (startedAt - waitStartedAt) / 1000)
    incCounter('poe2_dash_upstream_wait_seconds_count', { host, priority })
    serverLog.debug(`[upstream] GET ${url} (${priority}, attempt ${attempt + 1}/${maxRetries + 1})`)
    let res: Response
    try {
      res = await fetch(url, {
        headers: {
          accept: 'application/json',
          ...(opts.userAgent ? { 'user-agent': opts.userAgent } : {})
        },
        signal: AbortSignal.timeout(opts.timeoutMs ?? limits.timeoutMs)
      })
    } catch (err) {
      serverLog.warn(`[upstream] request failed for ${host} after ${Date.now() - startedAt}ms`, err)
      incCounter('poe2_dash_upstream_requests_total', { host, priority, result: 'error' })
      recordRateLimitActivity(activity)
      throw err
    }
    const durationMs = Date.now() - startedAt
    serverLog.debug(`[upstream] ${res.status} ${host} in ${durationMs}ms (attempt ${attempt + 1})`)
    incCounter('poe2_dash_upstream_requests_total', { host, priority, result: statusClass(res.status) })
    recordRateLimitActivity(activity)

    if (res.status === 429) {
      incCounter('poe2_dash_upstream_rate_limited_total', { host })
      recordRateLimitActivity('rateLimited')
      const retryAfter = Number(res.headers.get('retry-after'))
      const backoff = Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : Math.min(30000, 5000 * 2 ** attempt)
      const state = hostState(host)
      state.lastRateLimitedAt = Date.now()
      state.blockedUntil = Math.max(state.blockedUntil, Date.now() + backoff)
      if (attempt >= maxRetries) {
        serverLog.warn(`[upstream] rate limit exceeded by ${host}, giving up after ${attempt + 1} attempt(s)`)
        pump(host)
        throw createError({
          statusCode: 429,
          statusMessage: `Rate limit exceeded by ${host}. Please try again later.`,
          data: { retryAfterMs: backoff }
        })
      }
      serverLog.warn(`[upstream] rate limited by ${host}, host cooldown ${backoff}ms (attempt ${attempt + 1}/${maxRetries + 1})`)
      continue
    }

    if (!res.ok) {
      throw createError({
        statusCode: res.status,
        statusMessage: `Upstream request to ${host} failed (${res.status})`
      })
    }

    const text = await res.text()
    if (!text) {
      serverLog.debug(`[upstream] empty response body from ${host}`)
      return null
    }
    try {
      return JSON.parse(text) as T
    } catch {
      throw createError({ statusCode: 502, statusMessage: `Invalid JSON from ${host}` })
    }
  }
}
