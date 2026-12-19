import type { ExchangeApiResponse } from '~~/shared/types/poe'
import { getExchangeProvider } from '~~/server/utils/providers'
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
