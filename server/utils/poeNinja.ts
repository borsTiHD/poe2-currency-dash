import type { ExchangeOverviewResponse, ExchangeType, PoeLeague } from '~~/shared/types/poe'

const BASE = 'https://poe.ninja/poe2/api/economy'

const USER_AGENT = 'poe2-currency-dash/0.1 (self-hosted dashboard)'

/**
 * Minimal server-side rate limiter.
 * poe.ninja limit: ~12 requests / 5 minutes. We enforce a conservative
 * minimum spacing between upstream requests so a burst of cache misses
 * cannot exhaust the budget. This is process-local (sufficient for a
 * single self-hosted instance).
 */
const MIN_INTERVAL_MS = 5000 // 5s between upstream calls => max 12/min worst case, well under 12/5min
let lastRequestAt = 0
let queue: Promise<void> = Promise.resolve()

async function waitForSlot(): Promise<void> {
  // serialize to avoid races
  const run = queue.then(async () => {
    const now = Date.now()
    const wait = Math.max(0, lastRequestAt + MIN_INTERVAL_MS - now)
    if (wait > 0) await sleep(wait)
    lastRequestAt = Date.now()
  })
  // keep chain alive even on error
  queue = run.catch(() => {})
  return run
}

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function fetchUpstream<T>(url: string, attempt = 0): Promise<T> {
  await waitForSlot()
  const res = await fetch(url, {
    headers: {
      'accept': 'application/json',
      'user-agent': USER_AGENT
    }
  })

  if (res.status === 429) {
    // Respect rate limit with exponential backoff, capped.
    if (attempt >= 3) {
      const err = createError({
        statusCode: 429,
        statusMessage: 'poe.ninja rate limit exceeded. Please try again later.'
      })
      throw err
    }
    const retryAfter = Number(res.headers.get('retry-after'))
    const backoff = Number.isFinite(retryAfter) && retryAfter > 0
      ? retryAfter * 1000
      : Math.min(30000, 5000 * Math.pow(2, attempt))
    await sleep(backoff)
    return fetchUpstream<T>(url, attempt + 1)
  }

  if (!res.ok) {
    throw createError({
      statusCode: res.status,
      statusMessage: `poe.ninja request failed (${res.status})`
    })
  }

  // Some endpoints return 200 with empty body for unknown/empty leagues.
  const text = await res.text()
  if (!text) {
    return { core: { items: [], rates: {}, primary: '' }, lines: [], items: [] } as T
  }
  try {
    return JSON.parse(text) as T
  } catch {
    throw createError({ statusCode: 502, statusMessage: 'Invalid JSON from poe.ninja' })
  }
}

export async function fetchLeagues(): Promise<PoeLeague[]> {
  return fetchUpstream<PoeLeague[]>(`${BASE}/leagues`)
}

export async function fetchExchangeOverview(
  league: string,
  type: ExchangeType
): Promise<ExchangeOverviewResponse> {
  const url = `${BASE}/exchange/current/overview?league=${encodeURIComponent(league)}&type=${encodeURIComponent(type)}`
  const data = await fetchUpstream<ExchangeOverviewResponse>(url)
  // normalize missing fields defensively
  return {
    core: {
      items: data.core?.items ?? [],
      rates: data.core?.rates ?? {},
      primary: data.core?.primary ?? '',
      secondary: data.core?.secondary
    },
    lines: Array.isArray(data.lines) ? data.lines : [],
    items: Array.isArray(data.items) ? data.items : []
  }
}
