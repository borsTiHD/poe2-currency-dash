import type { ExchangeType, SnapshotRecord } from '~~/shared/types/poe'
import { findUnsettledIds, SETTLED_NEIGHBOR_LIMIT, SETTLED_WINDOW_MS } from '~~/shared/utils/settledRates'
import { readHistoryVersion } from '~~/server/utils/historyCache'
import { readRatesAround } from '~~/server/utils/snapshotStore'

const MAX_CACHE_ENTRIES = 500
const cache = new Map<string, string[]>()

/**
 * Ids whose price in `snapshot` is not backed by the snapshots around it (`findUnsettledIds`). For the latest
 * snapshot only older ones exist. Cached per snapshot until the category gets a new one.
 */
export async function readUnsettledIds(league: string, type: ExchangeType, snapshot: Pick<SnapshotRecord, 't' | 'rates'>): Promise<string[]> {
  const key = JSON.stringify([league, type, snapshot.t, readHistoryVersion(league, type)])
  const cached = cache.get(key)
  if (cached) return cached
  const neighbors = await readRatesAround(league, type, snapshot.t, SETTLED_WINDOW_MS, SETTLED_NEIGHBOR_LIMIT)
  const ids = findUnsettledIds(snapshot.rates, neighbors)
  cache.set(key, ids)
  if (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value!)
  return ids
}
