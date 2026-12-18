import { AsyncLocalStorage } from 'node:async_hooks'
import { serverLog } from '~~/server/utils/serverLog'
import { resolveUpstreamLimits } from '~~/server/utils/limits'

export type UpstreamPriority = 'scheduler' | 'interactive'

interface UpstreamOptions {
  minIntervalMs?: number
  userAgent?: string
  timeoutMs?: number
  maxRetries?: number
  priority?: UpstreamPriority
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
  waiters: Waiter[]
  interactiveHits: number[]
  timer: ReturnType<typeof setTimeout> | null
}

const hosts = new Map<string, HostState>()
const priorityContext = new AsyncLocalStorage<UpstreamPriority>()

/** Runs `fn` so that all upstream requests made inside it use the given priority. */
export function runWithUpstreamPriority<T>(priority: UpstreamPriority, fn: () => T): T {
  return priorityContext.run(priority, fn)
}

export function currentUpstreamPriority(): UpstreamPriority {
  return priorityContext.getStore() ?? 'interactive'
}

function hostState(host: string): HostState {
  let state = hosts.get(host)
  if (!state) {
    state = { lastRequestAt: 0, blockedUntil: 0, waiters: [], interactiveHits: [], timer: null }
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
        serverLog.warn(`[upstream] dropping user request for ${host}: no free slot within its wait limit (capacity reserved for scheduler)`)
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
  const deadline = priority === 'interactive' ? Date.now() + limits.interactiveMaxWaitMs : null

  for (let attempt = 0; ; attempt++) {
    await waitForSlot(host, minIntervalMs, priority, deadline)
    const startedAt = Date.now()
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
      throw err
    }
    const durationMs = Date.now() - startedAt
    serverLog.debug(`[upstream] ${res.status} ${host} in ${durationMs}ms (attempt ${attempt + 1})`)

    if (res.status === 429) {
      const retryAfter = Number(res.headers.get('retry-after'))
      const backoff = Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : Math.min(30000, 5000 * 2 ** attempt)
      const state = hostState(host)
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
