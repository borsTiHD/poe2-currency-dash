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
