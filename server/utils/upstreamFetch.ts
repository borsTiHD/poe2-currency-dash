import { serverLog } from '~~/server/utils/serverLog'

interface UpstreamOptions {
  minIntervalMs?: number
  userAgent?: string
  timeoutMs?: number
  maxRetries?: number
}

interface HostState {
  lastRequestAt: number
  queue: Promise<void>
}

const DEFAULT_MIN_INTERVAL_MS = 5000
const DEFAULT_TIMEOUT_MS = 15000
const DEFAULT_MAX_RETRIES = 3

const hosts = new Map<string, HostState>()

function hostState(host: string): HostState {
  let state = hosts.get(host)
  if (!state) {
    state = { lastRequestAt: 0, queue: Promise.resolve() }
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

async function waitForSlot(host: string, minIntervalMs: number): Promise<void> {
  const state = hostState(host)
  const run = state.queue.then(async () => {
    const wait = Math.max(0, state.lastRequestAt + minIntervalMs - Date.now())
    if (wait > 0) {
      serverLog.debug(`[upstream] waiting ${Math.ceil(wait)}ms for ${host} rate limit slot`)
      await sleep(wait)
    }
    state.lastRequestAt = Date.now()
  })
  state.queue = run.catch(() => {})
  return run
}

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * Rate-limited upstream JSON fetch with a per-host request queue.
 * Enforces minimum spacing between requests to the same host and backs off
 * on HTTP 429 (honouring Retry-After when present). An empty body resolves
 * to null so callers can normalize "unknown league" responses.
 */
export async function fetchUpstreamJson<T>(url: string, opts: UpstreamOptions = {}): Promise<T | null> {
  const minIntervalMs = opts.minIntervalMs ?? DEFAULT_MIN_INTERVAL_MS
  const maxRetries = opts.maxRetries ?? DEFAULT_MAX_RETRIES
  const host = hostOf(url)

  for (let attempt = 0; ; attempt++) {
    await waitForSlot(host, minIntervalMs)
    const startedAt = Date.now()
    serverLog.debug(`[upstream] GET ${url} (attempt ${attempt + 1}/${maxRetries + 1})`)
    let res: Response
    try {
      res = await fetch(url, {
        headers: {
          accept: 'application/json',
          ...(opts.userAgent ? { 'user-agent': opts.userAgent } : {})
        },
        signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS)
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
      if (attempt >= maxRetries) {
        serverLog.warn(`[upstream] rate limit exceeded by ${host}, giving up after ${attempt + 1} attempt(s)`)
        throw createError({
          statusCode: 429,
          statusMessage: `Rate limit exceeded by ${host}. Please try again later.`,
          data: { retryAfterMs: backoff }
        })
      }
      serverLog.warn(`[upstream] rate limited by ${host}, retrying in ${backoff}ms (attempt ${attempt + 1}/${maxRetries + 1})`)
      await sleep(backoff)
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
