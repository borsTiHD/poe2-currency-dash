import type { H3Event } from 'h3'
import type { ExchangeApiResponse } from '~~/shared/types/poe'
import { getExchangeProvider } from '~~/server/utils/providers'
import { resolveCacheLimits } from '~~/server/utils/limits'
import { serverLog } from '~~/server/utils/serverLog'

export const EXCHANGE_CACHE_NAME = 'poe2-exchange'

const EXCHANGE_CACHE_BASE = '/cache'
const EXCHANGE_CACHE_GROUP = 'nitro/handlers'

export function exchangeCacheKey(league: string, type: string): string {
  return `exchange:${getExchangeProvider().name}:${league}:${type}`
}

function storageKey(cacheKey: string): string {
  return [EXCHANGE_CACHE_BASE, EXCHANGE_CACHE_GROUP, EXCHANGE_CACHE_NAME, `${cacheKey.replace(/\W/g, '')}.json`].join(':')
}

/**
 * Drops the cached `/api/exchange` response for a league/type so the next
 * request rebuilds it (mirrors the storage key layout of Nitro's
 * defineCachedEventHandler, including the HEAD variant). Best-effort.
 */
export async function invalidateExchangeCache(league: string, type: string): Promise<void> {
  const key = exchangeCacheKey(league, type)
  try {
    const storage = useStorage()
    await Promise.all([
      storage.removeItem(storageKey(key)),
      storage.removeItem(storageKey(key).replace(/\.json$/, ':HEAD.json'))
    ])
  } catch (err) {
    serverLog.warn('[cache] failed to invalidate exchange cache', { league, type, error: err instanceof Error ? err.message : String(err) })
  }
}

/** Cached `/api/exchange` response body for a league/type, if any (never triggers a request). Best-effort. */
export async function readCachedExchange(league: string, type: string): Promise<ExchangeApiResponse | null> {
  try {
    const entry = await useStorage().getItem<{ value?: { body?: unknown } }>(storageKey(exchangeCacheKey(league, type)))
    const raw = entry?.value?.body
    const body = typeof raw === 'string' ? JSON.parse(raw) as unknown : raw
    if (!body || typeof body !== 'object') return null
    const response = body as Partial<ExchangeApiResponse>
    if (response.league !== league || response.type !== type || !Array.isArray(response.lines)) return null
    return response as ExchangeApiResponse
  } catch (err) {
    serverLog.warn('[cache] failed to read cached exchange response', { league, type, error: err instanceof Error ? err.message : String(err) })
    return null
  }
}

/** Older responses are only shown while the provider does not answer; younger ones are shown while they are refreshed. */
export const EXCHANGE_MAX_STALE_MS = 60 * 60_000
/** After a failed refresh the old response is shown again without waiting. */
const REFRESH_PAUSE_MS = 60_000

interface CachedResponse {
  /** Time of the entry in epoch ms. */
  mtime?: number
  value?: { body?: unknown }
}

/** Outdated entries taken out of the cache while their refresh is running. */
const outdatedEntries = new Map<string, CachedResponse>()
const refreshPausedUntil = new Map<string, number>()

export function resetExchangeRefreshState(): void {
  outdatedEntries.clear()
  refreshPausedUntil.clear()
}

function isOutdated(entry: CachedResponse | null, now: number): entry is CachedResponse {
  if (!entry?.value?.body || typeof entry.mtime !== 'number') return false
  return now - entry.mtime > Math.max(EXCHANGE_MAX_STALE_MS, resolveCacheLimits().exchangeSeconds * 1000)
}

function isRequestError(err: unknown): boolean {
  const status = (err as { statusCode?: unknown } | null)?.statusCode
  return typeof status === 'number' && status >= 400 && status < 500 && status !== 429
}

/**
 * Nitro answers from the cache however old the entry is and refreshes it afterwards, so the first visitor
 * after a long break would see prices of days ago. Here such a request waits for the new prices; the old
 * ones are only the answer when the provider fails.
 */
export async function withoutOutdatedExchange(event: H3Event, league: string, type: string, respond: () => Promise<unknown>): Promise<unknown> {
  if (event.method === 'HEAD') return respond()
  const key = storageKey(exchangeCacheKey(league, type))
  if ((refreshPausedUntil.get(key) ?? 0) > Date.now()) return respond()
  const storage = useStorage()
  const stored = await storage.getItem<CachedResponse>(key).catch(() => null)
  const outdated = stored ?? outdatedEntries.get(key) ?? null
  if (!isOutdated(outdated, Date.now())) return respond()
  outdatedEntries.set(key, outdated)
  try {
    if (stored) await storage.removeItem(key)
    return await respond()
  } catch (err) {
    if (isRequestError(err)) throw err
    refreshPausedUntil.set(key, Date.now() + REFRESH_PAUSE_MS)
    if (!await storage.getItem(key)) await storage.setItem(key, outdated as never)
    serverLog.warn('[api] exchange refresh failed, answering with the outdated response', {
      league,
      type,
      error: err instanceof Error ? err.message : String(err)
    })
    return outdated.value?.body
  } finally {
    outdatedEntries.delete(key)
  }
}
